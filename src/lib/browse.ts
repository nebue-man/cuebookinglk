// Which Listed Venues the homepage shows, and in what order. It runs in the Player's
// browser, so a location shared for "Near me" never leaves their device.
import { isOpenAt, type OpeningHours } from "./availability";
import { colomboDate } from "./colombo";

export type Place = { name: string; slug: string };
export type Coordinates = { lat: number; lng: number };

/** What the homepage knows about a Venue. All of it is public. */
export type VenueSummary = Coordinates & {
  slug: string;
  name: string;
  town: Place;
  district: Place;
  openingHours: OpeningHours[];
  /** One for each Game Type with a Table taking bookings, in alphabetical order. */
  games: { gameType: string; fromPricePerHourLkr: number }[];
};

export type PlaceFilter = { kind: "town" | "district"; slug: string };

export type BrowseFilters = { place?: PlaceFilter; gameType?: string; near?: Coordinates };

export type FoundVenue = VenueSummary & {
  isOpen: boolean;
  /** For the Game Type picked, or the cheapest of all. Null if no Table is taking bookings. */
  fromPricePerHourLkr: number | null;
  /** In a straight line, from the Player or from the place they picked. */
  distanceKm: number | null;
};

type Input = { venues: VenueSummary[]; now: Date; filters: BrowseFilters };

export function browseVenues({ venues, now, filters }: Input): {
  venues: FoundVenue[];
  /** When nothing matches: Venues elsewhere with the Game Type, closest first. */
  alternatives: FoundVenue[];
} {
  const { place, gameType, near } = filters;
  const inPlace = venues.filter((venue) => !place || venue[place.kind].slug === place.slug);
  const pricesOf = (venue: VenueSummary) =>
    venue.games
      .filter((game) => !gameType || game.gameType === gameType)
      .map((game) => game.fromPricePerHourLkr);
  const hasGameType = (venue: VenueSummary) => !gameType || pricesOf(venue).length > 0;

  const describeAll = (list: VenueSummary[], from?: Coordinates): FoundVenue[] =>
    list.map((venue) => ({
      ...venue,
      isOpen: isOpenAt(venue.openingHours, now),
      fromPricePerHourLkr: pricesOf(venue).length > 0 ? Math.min(...pricesOf(venue)) : null,
      distanceKm: from ? distanceKm(from, venue) : null,
    }));

  const matches = describeAll(inPlace.filter(hasGameType), near);
  if (matches.length === 0 && inPlace.length > 0) {
    const elsewhere = describeAll(venues.filter(hasGameType), middleOf(inPlace));
    return { venues: [], alternatives: elsewhere.sort(byDistance) };
  }
  return { venues: matches.sort(near ? byDistance : openThenShuffled(now)), alternatives: [] };
}

/** The Districts and Towns that have a Venue, for the list a Player picks from. */
export function listPlaces(venues: VenueSummary[]): (Place & { towns: Place[] })[] {
  const districts = new Map<string, Place & { towns: Map<string, Place> }>();
  for (const { district, town } of venues) {
    const entry = districts.get(district.slug) ?? { ...district, towns: new Map() };
    entry.towns.set(town.slug, town);
    districts.set(district.slug, entry);
  }
  return [...districts.values()]
    .map((district) => ({ ...district, towns: [...district.towns.values()].sort(byName) }))
    .sort(byName);
}

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name);
const byDistance = (a: FoundVenue, b: FoundVenue) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0);

/** Open now first. The rest of the order changes daily, so every Owner gets a turn near the top. */
function openThenShuffled(now: Date) {
  const today = colomboDate(now.getTime());
  const turn = (venue: FoundVenue) => hash(`${today} ${venue.slug}`);
  return (a: FoundVenue, b: FoundVenue) =>
    Number(b.isOpen) - Number(a.isOpen) || turn(a) - turn(b);
}

/** FNV-1a, then mixed so that similar texts land far apart. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function middleOf(venues: Coordinates[]): Coordinates {
  const mean = (pick: (v: Coordinates) => number) =>
    venues.reduce((sum, v) => sum + pick(v), 0) / venues.length;
  return { lat: mean((v) => v.lat), lng: mean((v) => v.lng) };
}

const EARTH_RADIUS_KM = 6371;

/** Along the Earth's surface in a straight line (the haversine formula). */
function distanceKm(a: Coordinates, b: Coordinates): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) *
      Math.cos(radians(b.lat)) *
      Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}
