import "server-only";
import { cache } from "react";
import type { Claim } from "./availability";
import type { VenueSummary } from "./browse";
import { db } from "./db";
import type { Venue } from "./venue";

/** Made up, never approved, and shown only in `npm run dev`. */
export const SAMPLE_SLUG = "sample-cue-room";
/** The sample's Booking Number until a real one is set. It reaches nobody. */
const PLACEHOLDER_NUMBER = "+99900000000";

const shownSample = () => (process.env.NODE_ENV === "development" ? SAMPLE_SLUG : null);

/** Every Listed Venue. Leaves out anything a Player shouldn't see, such as the Booking Number. */
export async function getListedVenues(): Promise<VenueSummary[]> {
  const sql = db();
  return sql<VenueSummary[]>`
    select v.slug, v.name, v.lat, v.lng,
      json_build_object('name', t.name, 'slug', t.slug) as town,
      json_build_object('name', d.name, 'slug', d.slug) as district,
      ${openingHours()} as "openingHours",
      array(select distinct g.name from tables b join game_types g on g.id = b.game_type_id
             where b.venue_id = v.id and b.is_active order by g.name) as "gameTypes",
      (select min(b.price_per_hour_lkr) from tables b
        where b.venue_id = v.id and b.is_active) as "fromPricePerHourLkr"
    from venues v
    join towns t on t.id = v.town_id
    join districts d on d.id = t.district_id
    where v.id in (select id from listed_venues) or v.slug = ${shownSample()}`;
}

/**
 * A Venue's public page, or null if it has never had one. `isTakingBookings` is false
 * once the Venue is no longer listed. Loads once per page view, however often it's called.
 */
export const getVenue = cache(
  async (slug: string): Promise<(Venue & { isTakingBookings: boolean }) | null> => {
    const sql = db();
    const [venue] = await sql<(Venue & { isTakingBookings: boolean })[]>`
      select v.slug, v.name, v.address, coalesce(v.description, '') as description,
        nullif(v.booking_number, ${PLACEHOLDER_NUMBER}) as "bookingNumber",
        v.min_booking_slots as "minBookingSlots",
        ${openingHours()} as "openingHours",
        (select coalesce(json_agg(json_build_object('id', b.id, 'name', b.name, 'gameType', g.name,
                  'pricePerHourLkr', b.price_per_hour_lkr, 'isActive', b.is_active)
                  order by b.sort_order, b.name), '[]')
           from tables b join game_types g on g.id = b.game_type_id
          where b.venue_id = v.id) as tables,
        v.id in (select id from listed_venues) or v.slug is not distinct from ${shownSample()}
          as "isTakingBookings"
      from venues v
      where v.slug = ${slug} and (v.first_public_at is not null or v.slug = ${shownSample()})`;
    return venue ?? null;
  },
);

/** What takes a Venue's Slots, from last night to the end of the booking window. */
export async function getClaims(slug: string, now: Date): Promise<Claim[]> {
  const sql = db();
  return sql<Claim[]>`
    select c.table_id as "tableId", c.status, lower(c.during) as "startsAt",
      upper(c.during) as "endsAt", c.expires_at as "expiresAt"
    from table_claims c
    join tables b on b.id = c.table_id
    join venues v on v.id = b.venue_id
    where v.slug = ${slug}
      and c.status in ('pending', 'confirmed', 'blocked')
      and c.during && tstzrange(${now}::timestamptz - interval '2 days',
                                ${now}::timestamptz + interval '17 days')`;
}

/** For a query with `venues v`. */
const openingHours = () => db()`
  (select coalesce(json_agg(json_build_object('weekday', h.weekday,
            'opensAt', to_char(h.opens_at, 'HH24:MI'), 'closesAt', to_char(h.closes_at, 'HH24:MI'))
            order by h.weekday, h.opens_at), '[]')
     from opening_hours h where h.venue_id = v.id)`;
