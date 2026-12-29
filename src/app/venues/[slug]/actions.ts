"use server";

import {
  prepareBookingRequest,
  type BookingRequestInput,
  type RequestResult,
} from "@/lib/booking-request";
import { getClaims, getVenue } from "@/lib/venues";

/** Anyone can call this with anything, so nothing about `input` is trusted. */
export async function requestBooking(
  slug: string,
  input: Record<keyof BookingRequestInput, string>,
): Promise<RequestResult> {
  const now = new Date();
  const [venue, claims] = await Promise.all([getVenue(String(slug)), getClaims(String(slug), now)]);
  if (!venue?.isTakingBookings) {
    return { ok: false, errors: { time: "This venue isn’t taking bookings right now." } };
  }

  return prepareBookingRequest({
    venue,
    claims,
    now,
    request: {
      date: String(input?.date),
      tableId: String(input?.tableId),
      startsAt: new Date(String(input?.startsAt)),
      endsAt: new Date(String(input?.endsAt)),
      playerName: String(input?.playerName ?? ""),
      playerWhatsapp: String(input?.playerWhatsapp ?? ""),
    },
  });
}
