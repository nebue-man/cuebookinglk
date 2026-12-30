"use server";

import { refresh } from "next/cache";
import { answerRequest, enterVenuePin, getRequest, isVenuePhone } from "@/lib/requests";

/** Returns what to tell the person, or null once the PIN is right. */
export async function enterPin(
  token: string,
  _previous: string | null,
  form: FormData,
): Promise<string | null> {
  const pin = String(form.get("pin")).replace(/\s/g, "");
  if (!/^[0-9]{6}$/.test(pin)) return "Enter the 6 digits of your venue’s PIN.";

  const request = await getRequest(String(token));
  if (!request?.pinHash) return "This link doesn’t work any more.";
  const result = await enterVenuePin(request.venueId, pin);
  if (result === "locked") return "Too many wrong PINs. Try again in 15 minutes.";
  if (result === "wrong") return "That PIN isn’t right. Try again.";
  refresh();
  return null;
}

export async function answer(token: string, accept: boolean) {
  const request = await getRequest(String(token));
  if (request && (await isVenuePhone(request))) {
    await answerRequest(String(token), accept === true ? "confirmed" : "rejected");
  }
  refresh(); // Shows the outcome, including when someone else answered first or time ran out.
}
