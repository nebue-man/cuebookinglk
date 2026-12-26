// Which Slots a Player can request. The rules are in docs/data-model.md.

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

export type Slot = { startsAt: Date; isFree: boolean };

export type Availability = {
  /** Opening days a Player can pick, as Colombo "YYYY-MM-DD". */
  dates: string[];
  /** The opening day shown. Slots after midnight belong to the day before. */
  date: string;
  tables: { tableId: string; slots: Slot[] }[];
};

type Input = {
  venue: { openingHours: OpeningHours[]; tables: { id: string; isActive: boolean }[] };
  claims: Claim[];
  now: Date;
  /** The day asked for. Anything outside the booking window falls back to the first day. */
  date?: string;
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SLOT = 30 * MINUTE;
const MIN_NOTICE = 30 * MINUTE;
const MAX_DAYS_AHEAD = 14;

// Colombo is UTC+5:30 all year.
const colomboTime = (date: string, time: string) => Date.parse(`${date}T${time}+05:30`);
const colomboDate = (instant: number) =>
  new Date(instant + 330 * MINUTE).toISOString().slice(0, 10);

function slotStarts(openingHours: OpeningHours[], date: string): number[] {
  const weekday = new Date(date).getUTCDay();
  const starts = new Set<number>();
  for (const hours of openingHours) {
    if (hours.weekday !== weekday) continue;
    const opens = colomboTime(date, hours.opensAt);
    let closes = colomboTime(date, hours.closesAt);
    if (closes <= opens) closes += DAY;
    for (let start = opens; start < closes; start += SLOT) starts.add(start);
  }
  return [...starts].sort((a, b) => a - b);
}

function takesSlots(claim: Claim, now: number): boolean {
  if (claim.status === "pending") return claim.expiresAt !== null && claim.expiresAt.getTime() > now;
  return claim.status === "confirmed" || claim.status === "blocked";
}

export function getAvailability({ venue, claims, now: nowDate, date: requested }: Input): Availability {
  const now = nowDate.getTime();
  const earliest = now + MIN_NOTICE;

  const dates = Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, day) => colomboDate(now + day * DAY));
  const lastNight = colomboDate(now - DAY);
  if (slotStarts(venue.openingHours, lastNight).some((start) => start >= earliest)) {
    dates.unshift(lastNight);
  }
  const date = dates.find((d) => d === requested) ?? dates[0];

  const starts = slotStarts(venue.openingHours, date);
  const taken = claims.filter((claim) => takesSlots(claim, now));

  return {
    dates,
    date,
    tables: venue.tables
      .filter((table) => table.isActive)
      .map((table) => ({
        tableId: table.id,
        slots: starts.map((start) => ({
          startsAt: new Date(start),
          isFree:
            start >= earliest &&
            !taken.some(
              (claim) =>
                claim.tableId === table.id &&
                claim.startsAt.getTime() < start + SLOT &&
                claim.endsAt.getTime() > start,
            ),
        })),
      })),
  };
}
