-- The confirm/reject link reaches the Venue through the Player's own WhatsApp, so holding the
-- link doesn't prove you are the Venue. A Venue PIN does. See docs/adr/0001.

create table venue_pins (
  venue_id         uuid primary key references venues (id) on delete cascade,
  pin_hash         text not null,                -- salted scrypt; see src/lib/pin.ts
  failed_attempts  smallint not null default 0,
  locked_until     timestamptz
);
alter table venue_pins enable row level security;

-- Counts a guess before it is checked, so guesses sent at the same moment can't slip past the
-- limit. The app sets failed_attempts back to 0 when the PIN is right. The tenth wrong guess in
-- a row stops all guessing for 15 minutes. Returns null while guessing is stopped.
create function count_pin_attempt(p_venue_id uuid)
returns text language sql as $$
  update venue_pins
     set failed_attempts = case when failed_attempts >= 10 then 1 else failed_attempts + 1 end,
         locked_until = case when failed_attempts = 9 then now() + interval '15 minutes' end
   where venue_id = p_venue_id
     and (locked_until is null or locked_until <= now())
  returning pin_hash;
$$;
