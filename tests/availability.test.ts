import { describe, expect, test } from "vitest";
import { getAvailability, type Claim, type OpeningHours } from "@/lib/availability";

// 2027-01-01 is a Friday. Times are Colombo local, UTC+5:30.
const colombo = (local: string) => new Date(`${local}:00+05:30`);

const FRIDAY = 5;
const everyDay = (opensAt: string, closesAt: string): OpeningHours[] =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt, closesAt }));

function availability(options: {
  openingHours?: OpeningHours[];
  claims?: Claim[];
  tables?: { id: string; isActive: boolean }[];
  minBookingSlots?: number;
  now?: string;
  date?: string;
}) {
  const {
    openingHours = everyDay("10:00", "12:00"),
    claims = [],
    tables = [{ id: "t1", isActive: true }],
    minBookingSlots = 1,
    now = "2027-01-01T08:00",
    date,
  } = options;
  const venue = { openingHours, tables, minBookingSlots };
  return getAvailability({ venue, claims, now: colombo(now), date });
}

/** Start times on the first Table, as Colombo "MM-DD HH:MM". */
const starts = (result: ReturnType<typeof availability>, onlyFree = false) =>
  result.tables[0].slots
    .filter((slot) => slot.isFree || !onlyFree)
    .map((slot) =>
      new Date(slot.startsAt.getTime() + 330 * 60_000).toISOString().slice(5, 16).replace("T", " "),
    );
const freeStarts = (result: ReturnType<typeof availability>) => starts(result, true);

const claim = (status: Claim["status"], from: string, to: string, expiresAt?: string): Claim => ({
  tableId: "t1",
  status,
  startsAt: colombo(from),
  endsAt: colombo(to),
  expiresAt: expiresAt ? colombo(expiresAt) : null,
});

describe("opening hours", () => {
  test("lists a Table's Slots within opening hours", () => {
    const openingHours = [{ weekday: FRIDAY, opensAt: "10:00", closesAt: "11:30" }];
    expect(availability({ openingHours }).tables).toEqual([
      {
        tableId: "t1",
        slots: [
          { startsAt: colombo("2027-01-01T10:00"), isFree: true },
          { startsAt: colombo("2027-01-01T10:30"), isFree: true },
          { startsAt: colombo("2027-01-01T11:00"), isFree: true },
        ],
      },
    ]);
  });

  test("has no Slots on a day the Venue is closed", () => {
    const openingHours = [{ weekday: FRIDAY, opensAt: "10:00", closesAt: "11:30" }];
    expect(starts(availability({ openingHours, date: "2027-01-02" }))).toEqual([]);
  });

  test("runs past midnight when closing is before opening", () => {
    const openingHours = [{ weekday: FRIDAY, opensAt: "23:00", closesAt: "01:00" }];
    expect(starts(availability({ openingHours }))).toEqual([
      "01-01 23:00", "01-01 23:30", "01-02 00:00", "01-02 00:30",
    ]);
  });

  test("covers 24 hours when closing equals opening", () => {
    const openingHours = [{ weekday: FRIDAY, opensAt: "00:00", closesAt: "00:00" }];
    expect(starts(availability({ openingHours }))).toHaveLength(48);
  });

  test("orders split shifts by time and lists a shared Slot once", () => {
    const openingHours = [
      { weekday: FRIDAY, opensAt: "18:00", closesAt: "19:00" },
      { weekday: FRIDAY, opensAt: "10:00", closesAt: "11:00" },
      { weekday: FRIDAY, opensAt: "10:30", closesAt: "11:30" },
    ];
    expect(starts(availability({ openingHours }))).toEqual([
      "01-01 10:00", "01-01 10:30", "01-01 11:00", "01-01 18:00", "01-01 18:30",
    ]);
  });
});

describe("taken Slots", () => {
  test.each(["confirmed", "blocked"] as const)("a %s claim takes only its own Slots", (status) => {
    const claims = [claim(status, "2027-01-01T10:30", "2027-01-01T11:30")];
    expect(freeStarts(availability({ claims }))).toEqual(["01-01 10:00", "01-01 11:30"]);
  });

  test("a live Hold takes its Slots", () => {
    const claims = [claim("pending", "2027-01-01T10:00", "2027-01-01T11:30", "2027-01-01T08:01")];
    expect(freeStarts(availability({ claims }))).toEqual(["01-01 11:30"]);
  });

  test("a Hold is over at the moment it expires, even if still stored as pending", () => {
    const claims = [claim("pending", "2027-01-01T10:00", "2027-01-01T11:30", "2027-01-01T08:00")];
    expect(freeStarts(availability({ claims }))).toHaveLength(4);
  });

  test.each(["rejected", "expired", "cancelled"] as const)("a %s claim takes nothing", (status) => {
    const claims = [claim(status, "2027-01-01T10:00", "2027-01-01T12:00", "2027-01-01T09:00")];
    expect(freeStarts(availability({ claims }))).toHaveLength(4);
  });

  test("a claim on one Table leaves the others free", () => {
    const tables = [{ id: "t2", isActive: true }];
    const claims = [claim("confirmed", "2027-01-01T10:00", "2027-01-01T12:00")];
    expect(freeStarts(availability({ claims, tables }))).toHaveLength(4);
  });

  test("an inactive Table is left out", () => {
    const tables = [{ id: "t1", isActive: false }, { id: "t2", isActive: true }];
    expect(availability({ tables }).tables.map((t) => t.tableId)).toEqual(["t2"]);
  });
});

describe("booking window", () => {
  test("a Slot is free until 30 minutes before it starts", () => {
    expect(freeStarts(availability({ now: "2027-01-01T10:00" }))).toEqual([
      "01-01 10:30", "01-01 11:00", "01-01 11:30",
    ]);
    expect(freeStarts(availability({ now: "2027-01-01T10:01" }))).toEqual([
      "01-01 11:00", "01-01 11:30",
    ]);
  });

  test("offers today and the next 14 days", () => {
    const { dates, date } = availability({});
    expect(dates).toHaveLength(15);
    expect(dates[0]).toBe("2027-01-01");
    expect(dates[14]).toBe("2027-01-15");
    expect(date).toBe("2027-01-01");
  });

  test("shows the day asked for, up to the last one", () => {
    const result = availability({ date: "2027-01-15" });
    expect(result.date).toBe("2027-01-15");
    expect(freeStarts(result)[0]).toBe("01-15 10:00");
  });

  test.each(["2027-01-16", "2026-12-31", "2027-02-31", "nonsense", ""])(
    "falls back to today when asked for %j",
    (date) => {
      expect(availability({ date }).date).toBe("2027-01-01");
    },
  );

  test("today is the Colombo date, not the UTC one", () => {
    expect(availability({ now: "2027-01-01T00:15" }).date).toBe("2027-01-01");
  });
});

describe("gaps shorter than the Minimum Booking Length", () => {
  test("a gap between claims that is too short isn't free", () => {
    const claims = [claim("confirmed", "2027-01-01T10:30", "2027-01-01T11:00")];
    expect(freeStarts(availability({ claims, minBookingSlots: 2 }))).toEqual([
      "01-01 11:00", "01-01 11:30",
    ]);
  });

  test("what is left of the day isn't free once it is too short", () => {
    expect(freeStarts(availability({ now: "2027-01-01T10:45", minBookingSlots: 2 }))).toEqual([]);
  });

  test("Slots on either side of a break don't add up", () => {
    const openingHours = [
      { weekday: FRIDAY, opensAt: "10:00", closesAt: "10:30" },
      { weekday: FRIDAY, opensAt: "18:00", closesAt: "18:30" },
    ];
    expect(freeStarts(availability({ openingHours, minBookingSlots: 2 }))).toEqual([]);
  });

  test("last night drops off when what is left of it is too short", () => {
    const openingHours = everyDay("18:00", "02:00");
    const now = "2027-01-02T00:45";
    expect(availability({ openingHours, now, minBookingSlots: 2 }).date).toBe("2027-01-02");
  });
});

describe("after midnight", () => {
  const openingHours = everyDay("18:00", "02:00");

  test("last night comes first while it still has Slots in the window", () => {
    const result = availability({ openingHours, now: "2027-01-02T00:45" });
    expect(result.dates.slice(0, 2)).toEqual(["2027-01-01", "2027-01-02"]);
    expect(result.dates.at(-1)).toBe("2027-01-16");
    expect(result.date).toBe("2027-01-01");
    expect(freeStarts(result)).toEqual(["01-02 01:30"]);
  });

  test("last night drops off once its last Slot is too close", () => {
    const result = availability({ openingHours, now: "2027-01-02T01:01" });
    expect(result.dates[0]).toBe("2027-01-02");
    expect(result.date).toBe("2027-01-02");
  });
});
