# CueBooking.lk

Find a billiard venue in Sri Lanka and book a table, confirmed over WhatsApp.

So far there is one page: a Venue's public profile, where a Player can pick free Slots and get a WhatsApp message to send. Nothing is saved yet. It uses made-up data from `src/lib/sample-data.ts`.

```sh
npm install
npm run dev        # http://localhost:3000
npm test           # free-Slot rules, and docs/schema.sql in PGlite
npm run typecheck
npm run lint
```

- [`GLOSSARY.md`](GLOSSARY.md): the words used in the code and docs
- [`docs/data-model.md`](docs/data-model.md): the data model and booking rules
- [`docs/adr`](docs/adr): why the main choices were made
