// Adds the sample Venue and its test Owner to the database in .env.local.
// Safe to run again: it only adds what is missing, and sets the Booking Number
// when SAMPLE_BOOKING_NUMBER is filled in. Run: node scripts/seed-sample-venue.mjs
//
// To remove them, delete the venues row first, then the auth.users row.
import { connect } from "./connect.mjs";

const sql = connect(); // Also loads .env.local.

const OWNER = "5a3b1e00-0000-4000-8000-000000000001";
const VENUE = "5a3b1e00-0000-4000-8000-000000000002";
const EMAIL = "sample-owner@example.com"; // example.com receives no mail, so nobody can sign in.
// No country has the code +999, so this can't reach a real person.
const PLACEHOLDER_NUMBER = "+99900000000";

const bookingNumber = process.env.SAMPLE_BOOKING_NUMBER?.trim() || null;
if (bookingNumber && !/^\+[1-9][0-9]{7,14}$/.test(bookingNumber)) {
  console.error("SAMPLE_BOOKING_NUMBER must look like +94771234567, with no spaces.");
  process.exit(1);
}

try {
  await sql.begin(async (tx) => {
    // Supabase Auth expects empty strings, not nulls, in the token columns.
    await tx`
      insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', ${OWNER}, 'authenticated', 'authenticated',
        ${EMAIL}, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
      on conflict (id) do nothing`;
    await tx`
      insert into auth.identities (user_id, provider_id, provider, identity_data, created_at, updated_at)
      values (${OWNER}, ${OWNER}, 'email',
        jsonb_build_object('sub', ${OWNER}::text, 'email', ${EMAIL}::text, 'email_verified', true),
        now(), now())
      on conflict (provider_id, provider) do nothing`;
    await tx`
      insert into owners (id, name, email, trial_ends_at)
      values (${OWNER}, 'Sample Owner', ${EMAIL}, (now() at time zone 'Asia/Colombo')::date + 30)
      on conflict (id) do nothing`;

    await tx`insert into game_types (name) values ('Snooker'), ('Pool') on conflict do nothing`;

    // Neither approved nor published, so it only shows in `npm run dev`. The map point is just central Colombo.
    const added = await tx`
      insert into venues (id, owner_id, town_id, name, slug, address, lat, lng,
        booking_number, min_booking_slots, description, is_published)
      select ${VENUE}, ${OWNER}, id, 'Sample Cue Room', 'sample-cue-room',
        '1 Example Road, Colombo', 6.9271, 79.8612, ${bookingNumber ?? PLACEHOLDER_NUMBER}, 2,
        'Two snooker tables and a pool table, open until 2 am every day.', false
      from towns where slug = 'colombo'
      on conflict (id) do nothing
      returning id`;

    if (added.length > 0) {
      await tx`
        insert into opening_hours (venue_id, weekday, opens_at, closes_at)
        select ${VENUE}, day, case when day in (0, 6) then time '10:00' else time '14:00' end, '02:00'
        from generate_series(0, 6) as day`;
      await tx`
        insert into tables (venue_id, game_type_id, name, price_per_hour_lkr, sort_order)
        select ${VENUE}, g.id, t.name, t.price, t.sort_order
        from (values ('Table 1', 'Snooker', 1200, 1), ('Table 2', 'Snooker', 1200, 2),
                     ('Table 3', 'Pool', 800, 3)) as t (name, game_type, price, sort_order)
        join game_types g on g.name = t.game_type`;
    } else if (bookingNumber) {
      await tx`update venues set booking_number = ${bookingNumber} where id = ${VENUE}`;
    }
  });
  console.log(`Sample Venue is in place, with ${bookingNumber ? "your" : "a placeholder"} Booking Number.`);
} catch (error) {
  console.error("Nothing was changed:", error.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
