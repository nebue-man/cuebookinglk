// Which Slots a Player can request. The rules are in docs/data-model.md.
import { colomboDate, colomboTime } from "./colombo";

export type OpeningHours = {
  /** 0 = Sunday. */
  weekday: number;
  /** Colombo time, "HH:MM". */
  opensAt: string;
  /** Colombo time. At or before `opensAt` means the Venue closes after midnight. */
  closesAt: string;
};

/** A `table_claims` row: a Booking Request at any stage, or a Blocked Slot. */
export type Claim = {
  tableId: string;
  status: "pending" | "confirmed" | "rejected" | "expired" | "cancelled" | "blocked";
  startsAt: Date;
  endsAt: Date;
  /** When the Hold ends. Null for a Blocked Slot. */
  expiresAt: Date | null;
};

export type Slot = {
  startsAt: Date;
  /** Can be part of a request: nobody has it, and the free run it is in is long enough. */
  isFree: boolean;
};

export type Availability = {
  /** Opening days a Player can pick, as Colombo "YYYY-MM-DD". */
  dates: string[];
  /** The opening day shown. Slots after midnight belong to the day before. */
  date: string;
  tables: { tableId: string; slots: Slot[] }[];
};

type Input = {
  venue: {
    openingHours: OpeningHours[];
    minBookingSlots: number;
    tables: { id: string; isActive: boolean }[];
  };
  claims: Claim[];
  now: Date;
  /** The day asked for. Anything outside the booking window falls back to the first day. */
  date?: string;
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const SLOT_MS = 30 * MINUTE;
const MIN_NOTICE = 30 * MINUTE;
const MAX_DAYS_AHEAD = 14;

/** The stretches a Venue is open on an opening day. The last may run past midnight. */
function openStretches(openingHours: OpeningHours[], date: string) {
  const weekday = new Date(date).getUTCDay();
  return openingHours
    .filter((hours) => hours.weekday === weekday)
    .map((hours) => {
      const opens = colomboTime(date, hours.opensAt);
      const closes = colomboTime(date, hours.closesAt);
      return { opens, closes: closes <= opens ? closes + DAY : closes };
    });
}

export function isOpenAt(openingHours: OpeningHours[], instant: Date): boolean {
  const now = instant.getTime();
  return [colomboDate(now - DAY), colomboDate(now)]
    .flatMap((date) => openStretches(openingHours, date))
    .some(({ opens, closes }) => opens <= now && now < closes);
}

function slotStarts(openingHours: OpeningHours[], date: string): number[] {
  const starts = new Set<number>();
  for (const { opens, closes } of openStretches(openingHours, date)) {
    for (let start = opens; start < closes; start += SLOT_MS) starts.add(start);
  }
  return [...starts].sort((a, b) => a - b);
}

/** Drops the starts whose back-to-back run has fewer than `min` Slots. */
function inLongEnoughRuns(starts: number[], min: number): number[] {
  const runs: number[][] = [];
  for (const start of starts) {
    const run = runs.at(-1);
    if (run && run.at(-1) === start - SLOT_MS) run.push(start);
    else runs.push([start]);
  }
  return runs.filter((run) => run.length >= min).flat();
}

function takesSlots(claim: Claim, now: number): boolean {
  if (claim.status === "pending") return claim.expiresAt !== null && claim.expiresAt.getTime() > now;
  return claim.status === "confirmed" || claim.status === "blocked";
}

export function getAvailability({ venue, claims, now: nowDate, date: requested }: Input): Availability {
  const now = nowDate.getTime();
  const requestable = (starts: number[]) =>
    inLongEnoughRuns(
      starts.filter((start) => start >= now + MIN_NOTICE),
      venue.minBookingSlots,
    );

  const dates = Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, day) => colomboDate(now + day * DAY));
  const lastNight = colomboDate(now - DAY);
  if (requestable(slotStarts(venue.openingHours, lastNight)).length > 0) {
    dates.unshift(lastNight);
  }
  const date = dates.find((d) => d === requested) ?? dates[0];

  const starts = slotStarts(venue.openingHours, date);
  const taken = claims.filter((claim) => takesSlots(claim, now));

  const isTaken = (tableId: string, start: number) =>
    taken.some(
      (claim) =>
        claim.tableId === tableId &&
        claim.startsAt.getTime() < start + SLOT_MS &&
        claim.endsAt.getTime() > start,
    );

  return {
    dates,
    date,
    tables: venue.tables
      .filter((table) => table.isActive)
      .map(({ id }) => {
        const free = new Set(requestable(starts.filter((start) => !isTaken(id, start))));
        return {
          tableId: id,
          slots: starts.map((start) => ({ startsAt: new Date(start), isFree: free.has(start) })),
        };
      }),
  };
}
