// Venue PINs. scripts/set-venue-pin.mjs loads this file directly, so it imports only from Node.
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

export const newPin = () => randomInt(1_000_000).toString().padStart(6, "0");

/** "salt:hash", both in hex. */
export function hashPin(pin: string, salt = randomBytes(16).toString("hex")): string {
  return `${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

export const isPin = (pin: string, pinHash: string) =>
  isSame(hashPin(pin, pinHash.split(":")[0]), pinHash);

/**
 * What a phone keeps after the right PIN is entered on it. It is made from the PIN's hash, so
 * setting a new PIN makes every phone ask again.
 */
export const phonePass = (venueId: string, pinHash: string) =>
  createHmac("sha256", pinHash).update(venueId).digest("hex");

export function isSame(a: string, b: string): boolean {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}
