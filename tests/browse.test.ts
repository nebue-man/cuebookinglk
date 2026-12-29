import { describe, expect, test } from "vitest";
import { browseVenues, listPlaces, type BrowseFilters, type VenueSummary } from "@/lib/browse";

const colombo = { name: "Colombo", slug: "colombo" };
const ratnapura = { name: "Ratnapura", slug: "ratnapura" };
const allWeek = (opensAt: string, closesAt: string) =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt, closesAt }));

function venue(slug: string, options: Partial<VenueSummary> = {}): VenueSummary {
  return {
    slug,
    name: slug,
    town: { name: "Colombo", slug: "colombo" },
    district: colombo,
    lat: 6.9271,
    lng: 79.8612,
    openingHours: allWeek("10:00", "22:00"),
    games: [{ gameType: "Snooker", fromPricePerHourLkr: 1200 }],
    ...options,
  };
}

const city = venue("city", {
  games: [
    { gameType: "Pool", fromPricePerHourLkr: 800 },
    { gameType: "Snooker", fromPricePerHourLkr: 1200 },
  ],
});
const nugegoda = venue("nugegoda", {
  town: { name: "Nugegoda", slug: "nugegoda" },
  lat: 6.8649,
  lng: 79.8997,
});
const balangoda = venue("balangoda", {
  town: { name: "Balangoda", slug: "balangoda" },
  district: ratnapura,
  lat: 6.6472,
  lng: 80.7046,
  games: [{ gameType: "Pool", fromPricePerHourLkr: 600 }],
});
const venues = [city, nugegoda, balangoda];

const NOON = new Date("2027-01-01T12:00:00+05:30");
const browse = (filters: BrowseFilters, options: { venues?: VenueSummary[]; now?: Date } = {}) =>
  browseVenues({ venues: options.venues ?? venues, now: options.now ?? NOON, filters });
const slugs = (list: { slug: string }[]) => list.map((v) => v.slug);

describe("the places to pick from", () => {
  test("groups Towns under their District, in alphabetical order", () => {
    expect(listPlaces([balangoda, nugegoda, city, nugegoda])).toEqual([
      {
        ...colombo,
        towns: [
          { name: "Colombo", slug: "colombo" },
          { name: "Nugegoda", slug: "nugegoda" },
        ],
      },
      { ...ratnapura, towns: [{ name: "Balangoda", slug: "balangoda" }] },
    ]);
  });
});

describe("filtering", () => {
  test("shows every Venue when nothing is picked", () => {
    expect(slugs(browse({}).venues).sort()).toEqual(["balangoda", "city", "nugegoda"]);
  });

  test("a District includes all its Towns", () => {
    const { venues: found } = browse({ place: { kind: "district", slug: "colombo" } });
    expect(slugs(found).sort()).toEqual(["city", "nugegoda"]);
  });

  test("a Town leaves out the rest of its District", () => {
    const { venues: found } = browse({ place: { kind: "town", slug: "colombo" } });
    expect(slugs(found)).toEqual(["city"]);
  });

  test("a Game Type keeps Venues that have it among others", () => {
    expect(slugs(browse({ gameType: "Pool" }).venues).sort()).toEqual(["balangoda", "city"]);
  });
});

describe("the price shown", () => {
  const priceOf = (filters: BrowseFilters, list = [city]) =>
    browse(filters, { venues: list }).venues[0].fromPricePerHourLkr;

  test("is the cheapest of all games when none is picked", () => {
    expect(priceOf({})).toBe(800);
  });

  test("is for the Game Type picked, not a cheaper one", () => {
    expect(priceOf({ gameType: "Snooker" })).toBe(1200);
  });

  test("is left out when no Table is taking bookings", () => {
    expect(priceOf({}, [venue("empty", { games: [] })])).toBeNull();
  });
});

describe("order", () => {
  test("puts Venues that are open now first", () => {
    const list = ["a", "b", "c", "d", "e", "f"].map((slug, i) =>
      venue(slug, { openingHours: allWeek(i % 2 ? "10:00" : "18:00", "22:00") }),
    );
    const { venues: found } = browse({}, { venues: list });
    expect(found.map((v) => v.isOpen)).toEqual([true, true, true, false, false, false]);
  });

  test("a Venue that closes at 2 am is open at 1 am, and closed at 2 am", () => {
    const late = [venue("late", { openingHours: [{ weekday: 5, opensAt: "18:00", closesAt: "02:00" }] })];
    // 2027-01-01 is a Friday.
    const isOpenAt = (time: string) =>
      browse({}, { venues: late, now: new Date(`2027-01-02T${time}:00+05:30`) }).venues[0].isOpen;
    expect(isOpenAt("01:00")).toBe(true);
    expect(isOpenAt("02:00")).toBe(false);
  });

  const many = Array.from({ length: 8 }, (_, i) => venue(`venue-${i}`));
  const orderOn = (local: string, list = many) =>
    slugs(browse({}, { venues: list, now: new Date(`${local}:00+05:30`) }).venues);

  test("stays the same all day in Colombo, whatever order Venues load in", () => {
    const morning = orderOn("2027-01-01T10:30");
    expect(orderOn("2027-01-01T21:30")).toEqual(morning);
    expect(orderOn("2027-01-01T10:30", [...many].reverse())).toEqual(morning);
  });

  test("gives every Venue a turn at the top over a month", () => {
    const tops = Array.from(
      { length: 31 },
      (_, day) => orderOn(`2027-01-${String(day + 1).padStart(2, "0")}T12:00`)[0],
    );
    expect(new Set(tops).size).toBe(many.length);
  });
});

describe("near me", () => {
  // Kandy.
  const near = { lat: 7.2906, lng: 80.6337 };

  test("puts the closest first with no distance limit, even when it is closed", () => {
    const closed = { ...balangoda, openingHours: [] };
    const { venues: found } = browse({ near }, { venues: [nugegoda, city, closed] });
    expect(slugs(found)).toEqual(["balangoda", "nugegoda", "city"]);
    // Kandy to Balangoda is about 72 km in a straight line, and to Colombo about 94 km.
    expect(found[0].distanceKm).toBeCloseTo(72, 0);
    expect(found[2].distanceKm).toBeCloseTo(94, 0);
  });

  test("works together with a Game Type", () => {
    expect(slugs(browse({ near, gameType: "Snooker" }).venues)).not.toContain("balangoda");
  });

  test("gives no distance unless a location is shared", () => {
    expect(browse({}).venues[0].distanceKm).toBeNull();
  });
});

describe("when nothing matches", () => {
  const snookerInBalangoda: BrowseFilters = {
    place: { kind: "town", slug: "balangoda" },
    gameType: "Snooker",
  };

  test("offers Venues with that Game Type, closest to the place first", () => {
    const result = browse(snookerInBalangoda);
    expect(result.venues).toEqual([]);
    expect(slugs(result.alternatives)).toEqual(["nugegoda", "city"]);
    expect(result.alternatives[0].distanceKm).toBeGreaterThan(80);
  });

  test("offers nothing extra when there are matches", () => {
    expect(browse({ gameType: "Pool" }).alternatives).toEqual([]);
  });
});
