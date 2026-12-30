import "server-only";
import { cache } from "react";
import type { Claim } from "./availability";
import type { VenueSummary } from "./browse";
import { db } from "./db";
import { hashToken } from "./requests";
import { PLACEHOLDER_NUMBER, SAMPLE_SLUG } from "./sample";
import type { Venue } from "./venue";

/** A Venue's public page. `isTakingBookings` is false once the Venue is no longer listed. */
export type VenuePage = Venue & { isTakingBookings: boolean };

/** Every Listed Venue, plus the sample in `npm run dev`. Leaves out anything a Player shouldn't see, such as the Booking Number. */
export async function getListedVenues(): Promise<VenueSummary[]> {
  const sql = db();
  return sql<VenueSummary[]>`
    select v.slug, v.name, v.lat, v.lng,
      json_build_object('name', t.name, 'slug', t.slug) as town,
      json_build_object('name', d.name, 'slug', d.slug) as district,
      ${openingHours()} as "openingHours",
      (select coalesce(json_agg(json_build_object('gameType', c.name, 'fromPricePerHourLkr', c.price)
                order by c.name), '[]')
         from (select g.name, min(b.price_per_hour_lkr) as price
                 from tables b join game_types g on g.id = b.game_type_id
                where b.venue_id = v.id and b.is_active
                group by g.name) c) as games
    from venues v
    join towns t on t.id = v.town_id
    join districts d on d.id = t.district_id
    where ${isListed()}`;
}

/**
 * Null if the Venue has never been listed.
 * Loads once per page view, however often it's called.
 */
export const getVenue = cache(
  async (slug: string): Promise<VenuePage | null> => {
    const sql = db();
    const [venue] = await sql<VenuePage[]>`
      select v.slug, v.name, v.address, coalesce(v.description, '') as description,
        nullif(v.booking_number, ${PLACEHOLDER_NUMBER}) as "bookingNumber",
        v.min_booking_slots as "minBookingSlots",
        ${openingHours()} as "openingHours",
        (select coalesce(json_agg(json_build_object('id', b.id, 'name', b.name, 'gameType', g.name,
                  'pricePerHourLkr', b.price_per_hour_lkr, 'isActive', b.is_active)
                  order by b.sort_order, b.name), '[]')
           from tables b join game_types g on g.id = b.game_type_id
          where b.venue_id = v.id) as tables,
        ${isListed()} as "isTakingBookings"
      from venues v
      where v.slug = ${slug} and (v.first_public_at is not null or ${isListed()})`;
    return venue ?? null;
  },
);

/**
 * What takes a Venue's Slots, from last night to the end of the booking window.
 * Leaves out the pending request with the token `except`, which is about to be replaced.
 */
export async function getClaims(
  slug: string,
  now: Date,
  except: string | null = null,
): Promise<Claim[]> {
  const sql = db();
  return sql<Claim[]>`
    select c.table_id as "tableId", c.status, lower(c.during) as "startsAt",
      upper(c.during) as "endsAt", c.expires_at as "expiresAt"
    from table_claims c
    join tables b on b.id = c.table_id
    join venues v on v.id = b.venue_id
    where v.slug = ${slug}
      and c.status in ('pending', 'confirmed', 'blocked')
      ${except ? sql`and not (c.status = 'pending' and c.response_token_hash = ${hashToken(except)})` : sql``}
      and c.during && tstzrange(${now}::timestamptz - interval '2 days',
                                ${now}::timestamptz + interval '17 days')`;
}

// These two go in a query with `venues v`.

/** Counts the sample Venue as listed, but only in `npm run dev`. */
const isListed = () => {
  const isDev = process.env.NODE_ENV === "development";
  return db()`(v.id in (select id from listed_venues) or (${isDev} and v.slug = ${SAMPLE_SLUG}))`;
};

const openingHours = () => db()`
  (select coalesce(json_agg(json_build_object('weekday', h.weekday,
            'opensAt', to_char(h.opens_at, 'HH24:MI'), 'closesAt', to_char(h.closes_at, 'HH24:MI'))
            order by h.weekday, h.opens_at), '[]')
     from opening_hours h where h.venue_id = v.id)`;
