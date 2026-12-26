import { readFileSync } from "node:fs";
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
  await db.exec(readFileSync(new URL("../docs/schema.sql", import.meta.url), "utf8"));
  await db.exec(`
    insert into auth.users values ('${OWNER}');
    insert into launch_areas (name, slug, is_live) values ('Colombo', 'colombo', true);
    insert into owners (id, name, email, trial_ends_at)
      values ('${OWNER}', 'Owner', 'owner@example.com', current_date + 30);
    insert into venues (id, owner_id, launch_area_id, name, slug, address, lat, lng, booking_number, is_published)
      values ('${VENUE}', '${OWNER}', 1, 'Venue', 'venue', 'Address', 6.9, 79.8, '+94771234567', true);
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
});
