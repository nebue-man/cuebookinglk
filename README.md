# CueBooking.lk

Find a billiard venue in Sri Lanka and book a table, confirmed over WhatsApp.

The homepage shows every Listed Venue, with filters for Town, District, Game Type and "Near me". A Venue's page shows its free Slots and writes a booking request to send on WhatsApp. Requests aren't saved yet.

It needs a Supabase database. Put its Transaction pooler address in `.env.local` as `DATABASE_URL`, with any symbols in the password percent-encoded. For a new database, run each file in `db/migrations` in order, then add the sample Venue:

```sh
node scripts/run-migration.mjs db/migrations/001_initial.sql
node scripts/run-migration.mjs db/migrations/002_towns_and_approval.sql
node scripts/run-migration.mjs db/migrations/003_first_public_at.sql
node scripts/seed-sample-venue.mjs
```

The sample Venue only shows in `npm run dev`.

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
