"use server";

import { headers } from "next/headers";
import {
  prepareBookingRequest,
  type BookingRequestInput,
  type RequestResult,
} from "@/lib/booking-request";
import { newToken, saveRequest } from "@/lib/requests";
import { getClaims, getVenue } from "@/lib/venues";

/**
 * Saves a request, which holds its Slots. `replaces` is the token of an earlier request that
 * the Player is changing. Anyone can call this with anything, so nothing given is trusted.
 */
export async function requestBooking(
  slug: string,
  input: Record<keyof BookingRequestInput, string>,
  replaces: string | null,
): Promise<RequestResult> {
  const now = new Date();
  const earlier = replaces ? String(replaces) : null;
  const [venue, claims] = await Promise.all([
    getVenue(String(slug)),
    getClaims(String(slug), now, earlier),
  ]);
  if (!venue?.isTakingBookings) {
    return { ok: false, errors: { time: "This venue isn’t taking bookings right now." } };
  }

  // Next.js has already checked that this matches the site's own address.
  const origin = (await headers()).get("origin");
  if (!origin) throw new Error("The request has no Origin header.");
  const token = newToken();

  const prepared = prepareBookingRequest({
    venue,
    claims,
    now,
    link: `${origin}/requests/${token}`,
    request: {
      date: String(input?.date),
      tableId: String(input?.tableId),
      startsAt: new Date(String(input?.startsAt)),
      endsAt: new Date(String(input?.endsAt)),
      playerName: String(input?.playerName ?? ""),
      playerWhatsapp: String(input?.playerWhatsapp ?? ""),
    },
  });
  if (!prepared.ok) return prepared;

  const { request, message, whatsappUrl, heldUntil } = prepared;
  if (!(await saveRequest(request, token, earlier))) {
    return { ok: false, errors: { time: "Someone just took that time. Please pick another." } };
  }
  return { ok: true, message, whatsappUrl, heldUntil, token };
}
