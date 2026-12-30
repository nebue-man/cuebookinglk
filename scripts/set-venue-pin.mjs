// Gives a Venue a new PIN and prints it once; only a hash is stored. Phones that knew the old
// PIN have to enter the new one. Run: node scripts/set-venue-pin.mjs sample-cue-room
import { hashPin, newPin } from "../src/lib/pin.ts";
import { connect } from "./connect.mjs";

const slug = process.argv[2];
if (!slug) {
  console.error("Say which Venue, by the last part of its page address.");
  process.exit(1);
}
const pin = newPin();
const sql = connect();
try {
  const [venue] = await sql`
    insert into venue_pins (venue_id, pin_hash)
    select id, ${hashPin(pin)} from venues where slug = ${slug}
    on conflict (venue_id) do update
      set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null
    returning venue_id`;
  if (venue) console.log(`The PIN for ${slug} is ${pin}. Write it down: it can't be shown again.`);
  else {
    console.error(`There is no Venue called ${slug}.`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error("Nothing was changed:", error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
