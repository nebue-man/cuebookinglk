# Data model

The schema is the migrations in [`db/migrations`](../db/migrations), applied in order. It follows the terms in [`GLOSSARY.md`](../GLOSSARY.md) and the approach in [ADR 0002](adr/0002-tech-stack.md).

```mermaid
erDiagram
  districts ||--o{ towns : "contains"
  towns ||--o{ venues : "has"
  owners ||--o{ venues : "manages"
  venues ||--o{ opening_hours : "open during"
  venues ||--o{ venue_photos : "shows"
  venues ||--o| venue_pins : "answers with"
  venues ||--o{ tables : "has"
  game_types ||--o{ tables : "is for"
  tables ||--o{ table_claims : "taken by"
```

| Glossary term | Where it lives |
|---|---|
| Venue, Owner, Town, District, Game Type, Table | Their own tables |
| Launch Area | Nowhere. It only says where sign-ups start |
| Approved Venue | `venues.approved_at` is set |
| Listed Venue | A row in the `listed_venues` view |
| Booking Number | `venues.booking_number` |
| Venue PIN | `venue_pins.pin_hash`, a salted hash. The PIN itself isn't stored |
| Player | No table. Each request stores `player_name` and `player_whatsapp` |
| Slot | No table. A 30-minute step inside `table_claims.during` |
| Booking Request, Hold, Expired Request, Booking | One `table_claims` row moving through `pending` → `confirmed` / `rejected` / `expired`. While it's `pending`, the row is the Hold, and `expires_at` is when the Hold ends |
| Cancelled Booking | A row moved from `confirmed` to `cancelled`, with `cancelled_at` set |
| Blocked Slot | A `table_claims` row with status `blocked` and no Player |
| No-show | `table_claims.no_show` on a confirmed row |
| Minimum Booking Length | `venues.min_booking_slots` |
| Subscription | `owners.trial_ends_at` and `owners.paid_until`. The `listed_venues` view applies them |

`table_claims` isn't a glossary word, and Players and Owners never see it. It's the one table that both Booking Requests and Blocked Slots live in, because the rule against overlaps can only cover rows in a single table.

## What the database enforces

These rules hold even if the app has a bug:

- **No overlaps.** Pending, confirmed and blocked rows on one Table can't share any time. Rejected, expired and cancelled rows don't count, so their Slots become free again.
- **Hold length.** `expires_at` is at most 30 minutes after the request was made, and never later than the booking's start.
- **Cancellation shape.** Only `cancelled` rows have a `cancelled_at`, and a cancelled row must have been answered by the Venue (`responded_at` set).
- **Slot boundaries.** Every range starts and ends on a :00 or :30 boundary and isn't empty. Colombo is UTC+5:30, so this check works on UTC times without converting them.
- **Request vs block shape.** A request must have a Player's name, a WhatsApp number and an expiry time. A block must have none of them.
- **No-shows** can only be marked on confirmed Bookings.
- **Listing.** `listed_venues` holds only Venues that are approved, published, and inside their Owner's trial or paid period.
- **Approval covers what was checked.** Changing a Venue's name, address, Town, map location or Booking Number clears `approved_at`, unless the same update sets a new approval.
- **Public page.** `first_public_at` is stamped the first time a Venue is listed, and it can't be erased.
- **Phone numbers** must be in international format (`+94…`), so the WhatsApp `wa.me` links work.

All of these are tested against the schema in PGlite (Postgres compiled to WebAssembly) by [`schema.test.ts`](../tests/schema.test.ts). That covers overlapping and adjacent requests, a block clashing with a request, an off-boundary time, a missing phone number, a stale Hold before and after expiry, Holds that are too long or run past the start, the confirm-then-cancel path freeing Slots, a Venue dropping out of the listing when its trial lapses, and every rule about approval.

## What the app enforces

These rules need Venue settings or the current time, so the server checks them before inserting a request:

- The range falls inside the Venue's `opening_hours`. A closing time at or before the opening time means the Venue closes after midnight.
- The length is at least `min_booking_slots`.
- The start is at least 30 minutes away, and the opening day is at most 14 days ahead.
- The Table is active and the Venue appears in `listed_venues`.
- New requests get `expires_at = least(now() + 30 minutes, start of the booking)`.
- Confirm and reject only succeed while the row is `pending` and `expires_at` is still in the future, in one `update … where`.
- Confirm and reject also need the Venue PIN to have been entered on that phone. `count_pin_attempt` stops all guessing at a Venue for 15 minutes after ten wrong PINs in a row. Phones that already know the PIN aren't affected. A new PIN makes every phone ask again.
- One WhatsApp number can have 3 requests waiting at once, and one internet connection 10, across all Venues. `request_limit_reached` counts them in the transaction that saves the request. Requests that were answered or ran out don't count.
- When a Player changes a request, the old one becomes `expired` in the same transaction that saves the new one.
- Cancel only succeeds on a `confirmed` row, and only from the Owner's dashboard. It sets `status = 'cancelled'` and `cancelled_at = now()`.
- Availability reads treat a `pending` row whose `expires_at` has passed as free, so they stay correct between sweeps.
- When an Owner looks at a Booking Request, the dashboard shows how many No-shows that number has had, counted across `table_claims`. Nothing is blocked automatically.
- `expire_stale_requests(table_id)` runs first in the same transaction. The Vercel Cron sweep calls it with no Table to cover all Tables.

## Decided (20 Dec 2026)

- **Hold length:** 30 minutes, cut short if the booking starts sooner. Requests sent while a Venue is closed will usually expire, and the Player has to ask again.
- **No-shows:** never block a number automatically. Owners see the count and decide.
- **Cancelling:** only Owners can cancel a confirmed Booking, from the dashboard. Players ask over WhatsApp.

## Decided (26 Dec 2026)

- **Special closures:** no separate concept at launch. The dashboard gets a "close for the day" button that adds Blocked Slots to every Table for that day. It blocks only Slots that are still free: the no-overlap rule means a block can't cover a Hold or a Booking, so the Owner answers or cancels those separately.
- **Managers:** no dashboard sign-in at launch. Only Owners sign in. Whoever holds the Booking Number works through the confirm/reject links.
- **Booking window:** a Slot can be requested from 30 minutes before it starts, so the Venue gets a full Hold to reply, up to 14 days ahead. Both limits are the same for every Venue.
- **Too-short gaps:** a free run shorter than the Venue's `min_booking_slots` shows as unavailable, since nobody can request it.
- **Late nights:** Slots after midnight belong to the day the Venue opened. 1:00 am on a Friday night session is listed under Friday, and Friday stays selectable after midnight while it still has Slots inside the booking window. The 14 days count opening days, in Colombo dates.

## Decided (29 Dec 2026)

- **Where Venues can be:** anywhere in Sri Lanka. Every Venue has a Town, and every Town belongs to one of the 25 Districts. Towns are added as Venues sign up.
- **Homepage:** shows every Listed Venue. Those open now come first, then the order is shuffled once a day so every Owner gets a turn near the top. There is no paid placement.
- **Finding a Venue:** by Town or District, by Game Type, or with "Near me", which puts the closest first with no distance limit. When a place has nothing with the chosen Game Type, the closest Venues that have it are offered.
- **Location stays on the Player's device:** the homepage sends every Listed Venue to the browser, and filtering and sorting happen there ([`browse.ts`](../src/lib/browse.ts)).
- **Approval:** an admin visits the Venue in Colombo and Balangoda. Elsewhere it's a video call and a test of the Booking Number.
- **No longer listed:** the Venue's page stays up without a booking form. Bookings stand, and pending Booking Requests can still be answered. A Venue that was never listed has no page.
- **Sample Venue:** never approved, and shown only by `npm run dev`.
- **Not at launch:** a map, search by name, reviews, price or free-time filters, other languages.

## Decided (30 Dec 2026)

- **Venue PIN:** answering from a link needs the Venue's 6-digit PIN, once per phone, because the Player can see the link too. An admin sets it with `scripts/set-venue-pin.mjs`.
- **Request limits:** 3 waiting per WhatsApp number, and 10 per internet connection because a number can be made up. The connection limit is higher because mobile networks put many people behind one address. A request's IP address is erased when it stops being pending.
