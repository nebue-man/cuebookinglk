"use server";

import {
  prepareBookingRequest,
  type BookingRequestInput,
  type RequestResult,
} from "@/lib/booking-request";
import { getClaims, getVenue } from "@/lib/sample-data";

/** Anyone can call this with anything, so nothing about `input` is trusted. */
export async function requestBooking(
  slug: string,
  input: Record<keyof BookingRequestInput, string>,
): Promise<RequestResult> {
  const venue = getVenue(String(slug));
  if (!venue) return { ok: false, errors: { time: "This venue isn’t taking bookings." } };

  const now = new Date();
  return prepareBookingRequest({
    venue,
    claims: getClaims(now),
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
