# Next.js and Postgres (Supabase), with double-booking stopped by the database

CueBooking.lk is one TypeScript codebase: a Next.js (App Router) app that serves the Player-facing pages, the Owner dashboard and the confirm/reject links. It's hosted on Vercel. Data lives in Postgres on Supabase, which also handles Owner sign-in and stores Venue photos. The database runs in the Mumbai region (ap-south-1), the closest one to Sri Lanka, and the Vercel functions run in the matching region (bom1). We chose this because the builder knows TypeScript and React, and because a single app on managed services is the quickest route to launch in Colombo and Balangoda.

## How the domain maps onto it

- **Slots** are not stored as rows. A Booking Request, Booking or Blocked Slot is one row holding a Table and a time range (`tstzrange`) whose edges fall on 30-minute boundaries. Times are stored in UTC and shown in `Asia/Colombo`, which is UTC+5:30 with no daylight saving.
- **No double-booking** is enforced by Postgres, not app code. An exclusion constraint (`btree_gist`) forbids overlapping ranges on the same Table among rows whose status is pending, confirmed or blocked. Two Players tapping the same Slot at once can't both get a Hold.
- **Holds expire lazily.** Each pending request has an `expires_at`. Before the app writes a new request for a Table, it marks that Table's pending requests that are past `expires_at` as expired, in the same transaction, so the constraint no longer counts them. Availability reads also treat a pending row past its `expires_at` as free, and a scheduled job (Vercel Cron) sweeps all Tables to keep the stored statuses tidy.
- **Confirm/reject links** carry a long random token, and only a hash of it is stored. They work without signing in, because the person holding the Booking Number may not be the Owner, but answering needs the Venue PIN ([ADR 0001](0001-whatsapp-click-to-chat-booking.md)). Each link can be answered once, and only while the request is still pending.
- **Owners** sign in with an emailed magic link (Supabase Auth). We're not using SMS one-time codes because each code costs money.
- **Players** have no account. A request stores their name and WhatsApp number, and that number is what an Owner's view of past No-shows is grouped by.
- **Nearby search** uses each Venue's stored latitude and longitude. The homepage sends every Listed Venue to the browser and works out distances there, so a Player's location never reaches the server. If there are ever too many Venues to send at once, this has to move into SQL, and PostGIS, which Supabase offers, can come in then.
- **Subscriptions are paid by hand** at launch, by bank transfer or cash. An admin records a `paid_until` date on the Owner. An approved, published Venue is listed while that date (or its free trial) hasn't passed. Online payment, likely through PayHere, can come later.

## Considered options

- **Laravel or Django** would be equally capable, but they'd mean working in a language the builder doesn't know.
- **Plain Postgres (Neon) plus a separate sign-in service** would cut the tie to Supabase, but it means more services to wire up. We use Supabase mainly as standard Postgres, so leaving later would be a database migration, not a rewrite.
- **Storing one row per Slot** would make reading availability simple, but it makes preventing double-booking and expiring Holds harder than a single range row with a constraint.

## Consequences

- Vercel's free Hobby plan is for non-commercial use only. Once Owners are paying, the app needs Vercel Pro (about USD 20 a month) or another host.
- The app relies on Postgres-specific features (`tstzrange`, exclusion constraints), so the database has to stay Postgres.
- If the sweep job stops, stored statuses go stale (rows stay `pending` past expiry), but availability and new requests stay correct because both check `expires_at` themselves.
