# CueBooking.lk

Find a billiard venue in Sri Lanka and book a table, confirmed over WhatsApp.

The homepage shows every Listed Venue, with filters for Town, District, Game Type and "Near me". A Venue's page shows its free Slots, holds the ones a Player asks for, and writes a message to send on WhatsApp. The link in that message shows the Player where the request stands, and lets the Venue confirm or reject it with its Venue PIN.

It needs a Supabase database. Put its Transaction pooler address in `.env.local` as `DATABASE_URL`, with any symbols in the password percent-encoded. For a new database, run each file in `db/migrations` in order, then add the sample Venue:

```sh
node scripts/run-migration.mjs db/migrations/001_initial.sql
node scripts/run-migration.mjs db/migrations/002_towns_and_approval.sql
node scripts/run-migration.mjs db/migrations/003_first_public_at.sql
node scripts/run-migration.mjs db/migrations/004_venue_pins.sql
node scripts/run-migration.mjs db/migrations/005_request_limits.sql
node scripts/seed-sample-venue.mjs
node scripts/set-venue-pin.mjs sample-cue-room
```

The last line prints the sample Venue's PIN. Run it with another Venue's slug to give that Venue a PIN, or a new one if the old one is lost or leaked. The sample Venue only shows in `npm run dev`.

```sh
npm install
npm run dev        # http://localhost:3000
npm test           # booking and homepage rules, and the migrations in PGlite
npm run typecheck
npm run lint
```

- [`GLOSSARY.md`](GLOSSARY.md): the words used in the code and docs
- [`docs/data-model.md`](docs/data-model.md): the data model and booking rules
- [`docs/adr`](docs/adr): why the main choices were made
