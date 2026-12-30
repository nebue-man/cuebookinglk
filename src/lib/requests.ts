import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import postgres from "postgres";
import type { Claim } from "./availability";
import type { CheckedRequest } from "./booking-request";
import { db } from "./db";
import { isPin, isSame, phonePass } from "./pin";

/** A saved Booking Request, as its link shows it. */
export type SavedRequest = {
  /** A pending request whose Hold has run out is already "expired" here. */
  status: Exclude<Claim["status"], "blocked">;
  startsAt: Date;
  endsAt: Date;
  expiresAt: Date;
  playerName: string;
  playerWhatsapp: string;
  tableName: string;
  gameType: string;
  venueId: string;
  venueName: string;
  venueSlug: string;
  /** Null until the Venue is given a PIN. Must not reach the browser. */
  pinHash: string | null;
};

/** The secret in a request's link. Hex, so WhatsApp can't cut off or format any of it. */
export const newToken = () => randomBytes(16).toString("hex");

/** Only this is stored, so nobody can rebuild a link from the database. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest();

/** Why a request wasn't saved: the time is gone, or the person has too many waiting. */
type NotSaved = "taken" | "number" | "connection";

class LimitReached extends Error {
  constructor(readonly limit: "number" | "connection") {
    super(`Too many requests waiting from one ${limit}.`);
  }
}

/**
 * Saves a request and its Hold. Returns null, or why it couldn't.
 * `ip` is the Player's address, if known. `replaces` is the token of the Player's earlier request, which gives up its Hold.
 */
export async function saveRequest(
  request: CheckedRequest,
  token: string,
  ip: string | null,
  replaces: string | null,
): Promise<NotSaved | null> {
  const { tableId, startsAt, endsAt, playerName, playerWhatsapp } = request;
  try {
    await db().begin(async (tx) => {
      if (replaces) {
        await tx`
          update table_claims set status = 'expired'
           where response_token_hash = ${hashToken(replaces)} and status = 'pending'`;
      }
      const [{ limit }] = await tx<{ limit: LimitReached["limit"] | null }[]>`
        select request_limit_reached(${playerWhatsapp}, ${ip}::inet) as "limit"`;
      if (limit) throw new LimitReached(limit); // Undoes the change above too.
      await tx`select expire_stale_requests(${tableId}::uuid)`;
      await tx`
        insert into table_claims (table_id, during, status, player_name, player_whatsapp,
          expires_at, response_token_hash, player_ip)
        values (${tableId}, tstzrange(${startsAt}::timestamptz, ${endsAt}::timestamptz), 'pending',
          ${playerName}, ${playerWhatsapp},
          least(now() + interval '30 minutes', ${startsAt}::timestamptz), ${hashToken(token)},
          ${ip}::inet)`;
    });
    return null;
  } catch (error) {
    if (error instanceof LimitReached) return error.limit;
    // The no_overlap rule, or a deadlock between two requests for the same time.
    if (error instanceof postgres.PostgresError && ["23P01", "40P01"].includes(error.code)) {
      return "taken";
    }
    throw error;
  }
}

export async function getRequest(token: string): Promise<SavedRequest | null> {
  const [request] = await db()<SavedRequest[]>`
    select case when c.status = 'pending' and c.expires_at <= now() then 'expired'
                else c.status::text end as status,
      lower(c.during) as "startsAt", upper(c.during) as "endsAt", c.expires_at as "expiresAt",
      c.player_name as "playerName", c.player_whatsapp as "playerWhatsapp",
      b.name as "tableName", g.name as "gameType",
      v.id as "venueId", v.name as "venueName", v.slug as "venueSlug", p.pin_hash as "pinHash"
    from table_claims c
    join tables b on b.id = c.table_id
    join game_types g on g.id = b.game_type_id
    join venues v on v.id = b.venue_id
    left join venue_pins p on p.venue_id = v.id
    where c.response_token_hash = ${hashToken(token)}`;
  return request ?? null;
}

/** Does nothing if the request was already answered or its Hold has run out. */
export async function answerRequest(token: string, answer: "confirmed" | "rejected") {
  await db()`
    update table_claims set status = ${answer}::claim_status, responded_at = now()
     where response_token_hash = ${hashToken(token)}
       and status = 'pending' and expires_at > now()`;
}

export type PinResult = "right" | "wrong" | "locked";

/** Remembers this phone if the PIN is right. Only a Server Action can call it, as it sets a cookie. */
export async function enterVenuePin(venueId: string, pin: string): Promise<PinResult> {
  const sql = db();
  const [{ pinHash }] = await sql<{ pinHash: string | null }[]>`
    select count_pin_attempt(${venueId}::uuid) as "pinHash"`;
  if (!pinHash) return "locked";
  if (!isPin(pin, pinHash)) return "wrong";

  await sql`
    update venue_pins set failed_attempts = 0, locked_until = null where venue_id = ${venueId}`;
  (await cookies()).set(cookieName(venueId), phonePass(venueId, pinHash), {
    path: "/requests",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 24 * 60 * 60,
  });
  return "right";
}

/** Whether the Venue's PIN has been entered on this phone. */
export async function isVenuePhone({ venueId, pinHash }: SavedRequest): Promise<boolean> {
  const pass = (await cookies()).get(cookieName(venueId))?.value;
  return pinHash !== null && pass !== undefined && isSame(pass, phonePass(venueId, pinHash));
}

const cookieName = (venueId: string) => `venue-${venueId}`;
