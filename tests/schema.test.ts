import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";

const OWNER = "00000000-0000-0000-0000-000000000001";
const VENUE = "10000000-0000-0000-0000-000000000001";
const TABLE = "20000000-0000-0000-0000-000000000001";
const OTHER_TABLE = "20000000-0000-0000-0000-000000000002";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  // Supabase provides auth.users; stand in for it here.
  await db.exec("create schema auth; create table auth.users (id uuid primary key);");
  const migrations = new URL("../db/migrations/", import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    await db.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  await db.exec(`
    insert into auth.users values ('${OWNER}');
    insert into owners (id, name, email, trial_ends_at)
      values ('${OWNER}', 'Owner', 'owner@example.com', current_date + 30);
    insert into venues (id, owner_id, town_id, name, slug, address, lat, lng, booking_number, is_published, approved_at)
      select '${VENUE}', '${OWNER}', id, 'Venue', 'venue', 'Address', 6.9, 79.8, '+94771234567', true, now()
      from towns where slug = 'balangoda';
    insert into game_types (name) values ('Snooker');
    insert into tables (id, venue_id, game_type_id, name, price_per_hour_lkr)
      values ('${TABLE}', '${VENUE}', 1, 'Table 1', 1000), ('${OTHER_TABLE}', '${VENUE}', 1, 'Table 2', 1000);`);
});
afterAll(() => db.close());

// now() is fixed inside a transaction, and rolling back isolates each test.
beforeEach(() => db.exec("begin"));
afterEach(() => db.exec("rollback"));

/** SQL for a time `hours` after the start of the current hour. */
const at = (hours: number) => `date_trunc('hour', now()) + interval '${hours} hours'`;

type RequestOptions = { table?: string; whatsapp?: string; expiresAt?: string; createdAt?: string };

async function request(from: string, to: string, options: RequestOptions = {}) {
  const {
    table = TABLE,
    whatsapp = "'+94770000000'",
    expiresAt = `least(now() + interval '30 minutes', ${from})`,
    createdAt = "now()",
  } = options;
  const { rows } = await db.query<{ id: string }>(`
    insert into table_claims (table_id, during, status, player_name, player_whatsapp, expires_at, created_at)
    values ('${table}', tstzrange(${from}, ${to}), 'pending', 'Player', ${whatsapp}, ${expiresAt}, ${createdAt})
    returning id`);
  return rows[0].id;
}

const block = (from: string, to: string, table = TABLE) =>
  db.query(`insert into table_claims (table_id, during, status)
            values ('${table}', tstzrange(${from}, ${to}), 'blocked')`);

const update = (id: string, set: string) =>
  db.query(`update table_claims set ${set} where id = '${id}'`);

const confirm = (id: string) => update(id, "status = 'confirmed', responded_at = now()");
const cancel = (id: string) => update(id, "status = 'cancelled', cancelled_at = now()");

const listedVenues = async () => (await db.query("select id from listed_venues")).rows.length;

describe("double-booking", () => {
  test("an overlapping request on the same Table is refused", async () => {
    await request(at(2), at(3));
    await expect(request(at(2.5), at(4))).rejects.toThrow(/no_overlap/);
  });

  test("a back-to-back request is accepted", async () => {
    await request(at(2), at(3));
    await request(at(3), at(4));
  });

  test("the same time on another Table is accepted", async () => {
    await request(at(2), at(3));
    await request(at(2), at(3), { table: OTHER_TABLE });
  });

  test("a Blocked Slot can't cover a Hold", async () => {
    await request(at(3), at(4));
    await expect(block(at(3), at(5))).rejects.toThrow(/no_overlap/);
  });

  test("a request can't take a Blocked Slot", async () => {
    await block(at(3), at(5));
    await expect(request(at(4), at(5))).rejects.toThrow(/no_overlap/);
  });
});

describe("shape of a request", () => {
  test("times off the 30-minute boundary are refused", async () => {
    const from = `${at(10)} + interval '15 minutes'`;
    await expect(request(from, at(11))).rejects.toThrow(/during_shape/);
  });

  test("a request without a WhatsApp number is refused", async () => {
    await expect(request(at(10), at(11), { whatsapp: "null" })).rejects.toThrow(/request_or_block/);
  });

  test("an empty time range is refused", async () => {
    await expect(request(at(10), at(10))).rejects.toThrow(/during_shape/);
  });

  test("a request without a Hold expiry is refused", async () => {
    await expect(request(at(10), at(11), { expiresAt: "null" })).rejects.toThrow(/request_or_block/);
  });

  test("a request without a Player's name is refused", async () => {
    const id = await request(at(10), at(11));
    await expect(update(id, "player_name = null")).rejects.toThrow(/request_or_block/);
  });

  test("a Blocked Slot can't carry a Player's details", async () => {
    await block(at(10), at(11));
    await expect(db.exec("update table_claims set player_name = 'Player'")).rejects.toThrow(
      /request_or_block/,
    );
  });

  test("a Booking Number in local format is refused", async () => {
    await expect(db.exec("update venues set booking_number = '0771234567'")).rejects.toThrow(
      /booking_number_check/,
    );
  });

  test("a WhatsApp number in local format is refused", async () => {
    await expect(request(at(10), at(11), { whatsapp: "'0770000000'" })).rejects.toThrow(
      /player_whatsapp_check/,
    );
  });
});

describe("Hold length", () => {
  test("a Hold over 30 minutes is refused", async () => {
    const expiresAt = "now() + interval '31 minutes'";
    await expect(request(at(10), at(11), { expiresAt })).rejects.toThrow(/hold_length/);
  });

  test("a Hold running past the start is refused", async () => {
    // Created 10 minutes before the start, so only the start-time limit is broken.
    const options = {
      createdAt: `${at(10)} - interval '10 minutes'`,
      expiresAt: `${at(10)} + interval '1 minute'`,
    };
    await expect(request(at(10), at(11), options)).rejects.toThrow(/hold_length/);
  });

  test("a Hold ending at the start is accepted", async () => {
    const options = { createdAt: `${at(10)} - interval '10 minutes'`, expiresAt: at(10) };
    await request(at(10), at(11), options);
  });
});

describe("cancelling and No-shows", () => {
  test("a request the Venue never answered can't be cancelled", async () => {
    const id = await request(at(20), at(22));
    await expect(cancel(id)).rejects.toThrow(/cancel_shape/);
  });

  test("a cancelled row must carry its cancellation time", async () => {
    const id = await request(at(20), at(22));
    await confirm(id);
    await expect(update(id, "status = 'cancelled'")).rejects.toThrow(/cancel_shape/);
  });

  test("a confirmed Booking can't carry a cancellation time", async () => {
    const id = await request(at(20), at(22));
    await confirm(id);
    await expect(update(id, "cancelled_at = now()")).rejects.toThrow(/cancel_shape/);
  });

  test("cancelling a Booking frees its Slots", async () => {
    const id = await request(at(20), at(22));
    await confirm(id);
    await cancel(id);
    await request(at(20), at(22));
  });

  test("a No-show can be marked on a confirmed Booking", async () => {
    const id = await request(at(20), at(22));
    await confirm(id);
    await update(id, "no_show = true");
  });

  test("a No-show can't be marked on a Cancelled Booking", async () => {
    const id = await request(at(20), at(22));
    await confirm(id);
    await cancel(id);
    await expect(update(id, "no_show = true")).rejects.toThrow(/no_show_only_on_booking/);
  });
});

describe("expiry", () => {
  const stale = {
    createdAt: "now() - interval '20 minutes'",
    expiresAt: "now() - interval '1 minute'",
  };

  test("a stale Hold still blocks until it is expired", async () => {
    await request(at(30), at(31), stale);
    await expect(request(at(30), at(31))).rejects.toThrow(/no_overlap/);
  });

  test("expiring stale requests frees their Slots and leaves live Holds alone", async () => {
    await request(at(30), at(31), stale);
    await request(at(32), at(33));
    const { rows } = await db.query<{ n: number }>(`select expire_stale_requests('${TABLE}') as n`);
    expect(rows[0].n).toBe(1);
    await request(at(30), at(31));
  });
});

describe("guessing a Venue's PIN", () => {
  beforeEach(() => db.query("insert into venue_pins (venue_id, pin_hash) values ($1, 'hash')", [VENUE]));

  /** What each of `times` guesses in a row gets back. */
  async function guess(times: number) {
    const answers: (string | null)[] = [];
    for (let i = 0; i < times; i++) {
      const { rows } = await db.query<{ hash: string | null }>(
        "select count_pin_attempt($1) as hash",
        [VENUE],
      );
      answers.push(rows[0].hash);
    }
    return answers;
  }

  test("stops after ten wrong guesses in a row", async () => {
    expect(await guess(11)).toEqual([...Array(10).fill("hash"), null]);
  });

  test("starts over once the 15 minutes are up", async () => {
    await guess(10);
    await db.exec("update venue_pins set locked_until = locked_until - interval '15 minutes'");
    expect(await guess(11)).toEqual([...Array(10).fill("hash"), null]);
  });

  test("gets nothing at a Venue without a PIN", async () => {
    await db.exec("delete from venue_pins");
    expect(await guess(1)).toEqual([null]);
  });
});

describe("how many requests one person can have waiting", () => {
  /** Adds `count` requests, an hour each, from the hour `from`. */
  async function waiting(count: number, from: number, whatsapp: string, ip: string | null = null) {
    for (let i = 0; i < count; i++) {
      const id = await request(at(from + i), at(from + i + 1), { whatsapp: `'${whatsapp}'` });
      if (ip) await update(id, `player_ip = '${ip}'`);
    }
  }
  async function limitFor(whatsapp: string, ip: string | null = null) {
    const { rows } = await db.query<{ reached: string | null }>(
      "select request_limit_reached($1, $2::inet) as reached",
      [whatsapp, ip],
    );
    return rows[0].reached;
  }
  const NIMAL = "+94770000001";
  const OTHER = "+94770000002";

  test("a third request is fine and a fourth isn't", async () => {
    await waiting(2, 40, NIMAL);
    expect(await limitFor(NIMAL)).toBeNull();
    await waiting(1, 42, NIMAL);
    expect(await limitFor(NIMAL)).toBe("number");
    expect(await limitFor(OTHER)).toBeNull();
  });

  test("answered requests don't count", async () => {
    await waiting(3, 40, NIMAL);
    await db.exec("update table_claims set status = 'confirmed', responded_at = now()");
    expect(await limitFor(NIMAL)).toBeNull();
  });

  test("requests whose Hold ran out don't count", async () => {
    await waiting(3, 40, NIMAL);
    await db.exec(
      "update table_claims set created_at = now() - interval '1 hour', expires_at = now() - interval '30 minutes'",
    );
    expect(await limitFor(NIMAL)).toBeNull();
  });

  test("changing the number doesn't get past ten from one connection", async () => {
    await waiting(9, 40, OTHER, "192.0.2.1");
    expect(await limitFor(NIMAL, "192.0.2.1")).toBeNull();
    await waiting(1, 49, OTHER, "192.0.2.1");
    expect(await limitFor(NIMAL, "192.0.2.1")).toBe("connection");
    expect(await limitFor(NIMAL, "192.0.2.2")).toBeNull();
  });

  test("IPv6 addresses from the same home count as one connection", async () => {
    await waiting(10, 40, OTHER, "2001:db8:0:1::5");
    expect(await limitFor(NIMAL, "2001:db8:0:1:aaaa::9")).toBe("connection");
    expect(await limitFor(NIMAL, "2001:db8:0:2::5")).toBeNull();
  });

  test("the address is forgotten once the request is answered", async () => {
    await waiting(1, 40, NIMAL, "192.0.2.1");
    await db.exec("update table_claims set status = 'rejected', responded_at = now()");
    const { rows } = await db.query("select player_ip from table_claims");
    expect(rows).toEqual([{ player_ip: null }]);
  });
});

describe("listing", () => {
  test("a published Venue is listed during its Owner's trial", async () => {
    expect(await listedVenues()).toBe(1);
  });

  test("a Venue drops out when the trial lapses", async () => {
    await db.exec("update owners set trial_ends_at = current_date - 2");
    expect(await listedVenues()).toBe(0);
  });

  test("a paid Venue stays listed after the trial", async () => {
    await db.exec("update owners set trial_ends_at = current_date - 2, paid_until = current_date + 10");
    expect(await listedVenues()).toBe(1);
  });

  test("a Venue the admin hasn't approved isn't listed", async () => {
    await db.exec("update venues set approved_at = null");
    expect(await listedVenues()).toBe(0);
  });

  test("an Approved Venue its Owner hasn't published isn't listed", async () => {
    await db.exec("update venues set is_published = false");
    expect(await listedVenues()).toBe(0);
  });
});

describe("approval", () => {
  test.each([
    ["name", "name = 'Other'"],
    ["address", "address = 'Elsewhere'"],
    ["map location", "lat = 7.1"],
    ["Town", "town_id = (select id from towns where slug = 'colombo')"],
    ["Booking Number", "booking_number = '+94770000001'"],
  ])("changing the %s removes it", async (_, change) => {
    await db.exec(`update venues set ${change}`);
    expect(await listedVenues()).toBe(0);
  });

  test("changing the description or shortest booking keeps it", async () => {
    await db.exec("update venues set description = 'New', min_booking_slots = 3");
    expect(await listedVenues()).toBe(1);
  });

  test("an admin can correct the details and approve them in one go", async () => {
    await db.exec("update venues set approved_at = null");
    await db.exec("update venues set address = 'Elsewhere', approved_at = now()");
    expect(await listedVenues()).toBe(1);
  });
});

describe("the public page", () => {
  const isPublic = async () =>
    (await db.query("select id from venues where first_public_at is not null")).rows.length === 1;

  test("a Venue keeps its page after it stops being listed", async () => {
    await db.exec("update venues set approved_at = null, is_published = false");
    expect(await isPublic()).toBe(true);
  });

  test("the date it went public can't be erased", async () => {
    await db.exec("update venues set is_published = false, first_public_at = null");
    expect(await isPublic()).toBe(true);
  });

  test("a Venue whose Owner's trial had lapsed gets a page only once the Owner pays", async () => {
    await db.exec(`
      update owners set trial_ends_at = current_date - 2;
      insert into venues (owner_id, town_id, name, slug, address, lat, lng, booking_number, is_published, approved_at)
      select owner_id, town_id, 'Late', 'late', address, lat, lng, booking_number, true, now() from venues`);
    const hasPage = async () =>
      (await db.query("select id from venues where slug = 'late' and first_public_at is not null"))
        .rows.length === 1;
    expect(await hasPage()).toBe(false);
    await db.exec("update owners set paid_until = current_date + 30");
    expect(await hasPage()).toBe(true);
  });

  test("a Venue has no page until it is both approved and published", async () => {
    await db.exec(`
      insert into venues (id, owner_id, town_id, name, slug, address, lat, lng, booking_number, approved_at)
      select gen_random_uuid(), owner_id, town_id, 'New', 'new', address, lat, lng, booking_number, now()
      from venues`);
    const firstPublic = async () =>
      (await db.query<{ at: Date | null }>("select first_public_at as at from venues where slug = 'new'"))
        .rows[0].at;
    expect(await firstPublic()).toBeNull();
    await db.exec("update venues set is_published = true where slug = 'new'");
    expect(await firstPublic()).not.toBeNull();
  });
});

describe("places", () => {
  test("there are 25 Districts, and Balangoda is in Ratnapura", async () => {
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from districts");
    expect(rows[0].n).toBe(25);
    const town = await db.query(
      "select d.slug from towns t join districts d on d.id = t.district_id where t.slug = 'balangoda'",
    );
    expect(town.rows).toEqual([{ slug: "ratnapura" }]);
  });
});
