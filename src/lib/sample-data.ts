// Made-up Venue and claims, standing in until the app reads from Supabase.
import type { Claim, OpeningHours } from "./availability";
import { colomboDate, colomboTime } from "./colombo";

export type Venue = {
  slug: string;
  name: string;
  address: string;
  description: string;
  minBookingSlots: number;
  openingHours: OpeningHours[];
  tables: {
    id: string;
    name: string;
    gameType: string;
    pricePerHourLkr: number;
    isActive: boolean;
  }[];
};

const venue: Venue = {
  slug: "sample-cue-room",
  name: "Sample Cue Room",
  address: "1 Example Road, Colombo",
  description: "Two snooker tables and a pool table, open until 2 am every day.",
  minBookingSlots: 2,
  openingHours: [
    { weekday: 0, opensAt: "10:00", closesAt: "02:00" },
    { weekday: 1, opensAt: "14:00", closesAt: "02:00" },
    { weekday: 2, opensAt: "14:00", closesAt: "02:00" },
    { weekday: 3, opensAt: "14:00", closesAt: "02:00" },
    { weekday: 4, opensAt: "14:00", closesAt: "02:00" },
    { weekday: 5, opensAt: "14:00", closesAt: "02:00" },
    { weekday: 6, opensAt: "10:00", closesAt: "02:00" },
  ],
  tables: [
    { id: "table-1", name: "Table 1", gameType: "Snooker", pricePerHourLkr: 1200, isActive: true },
    { id: "table-2", name: "Table 2", gameType: "Snooker", pricePerHourLkr: 1200, isActive: true },
    { id: "table-3", name: "Table 3", gameType: "Pool", pricePerHourLkr: 800, isActive: true },
  ],
};

export function getVenue(slug: string): Venue | null {
  return slug === venue.slug ? venue : null;
}

/** The same few claims every day, from last night to the end of the booking window. */
export function getClaims(now: Date): Claim[] {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const today = colomboTime(colomboDate(now.getTime()), "00:00");

  const claims: Claim[] = [];
  for (let day = -1; day <= 14; day++) {
    const claim = (
      tableId: string,
      status: Claim["status"],
      from: number,
      to: number,
    ): Claim => ({
      tableId,
      status,
      startsAt: new Date(today + day * DAY + from * HOUR),
      endsAt: new Date(today + day * DAY + to * HOUR),
      // A Hold never outlasts the start of its booking.
      expiresAt:
        status === "blocked"
          ? null
          : new Date(Math.min(now.getTime() + 0.25 * HOUR, today + day * DAY + from * HOUR)),
    });
    claims.push(
      claim("table-1", "confirmed", 18, 20),
      claim("table-1", "pending", 21, 22),
      claim("table-2", "confirmed", 16.5, 18),
      claim("table-2", "confirmed", 24, 25),
      claim("table-3", "blocked", 14, 16),
      claim("table-3", "cancelled", 19, 21),
    );
  }
  return claims;
}
