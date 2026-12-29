-- CueBooking.lk data model. See docs/data-model.md for the reasoning.
-- Targets Postgres 15+ on Supabase. Already applied: change the database with a new migration.

create extension if not exists btree_gist;

-- ---------------------------------------------------------------- places and people

create table launch_areas (
  id         smallint generated always as identity primary key,
  name       text not null unique,            -- 'Colombo', 'Balangoda'
  slug       text not null unique,
  is_live    boolean not null default false
);

-- One row per signed-in Owner; id is the Supabase Auth user id.
create table owners (
  id             uuid primary key references auth.users (id) on delete cascade,
  name           text not null,
  email          text not null unique,
  trial_ends_at  date not null,               -- free trial, in Asia/Colombo dates
  paid_until     date,                        -- set by an admin when a payment comes in
  created_at     timestamptz not null default now()
);

create table admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table venues (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null references owners (id),
  launch_area_id        smallint not null references launch_areas (id),
  name                  text not null,
  slug                  text not null unique,           -- public profile URL
  address               text not null,
  lat                   double precision not null check (lat between -90 and 90),
  lng                   double precision not null check (lng between -180 and 180),
  booking_number        text not null check (booking_number ~ '^\+[1-9][0-9]{7,14}$'),  -- E.164
  min_booking_slots     smallint not null default 2 check (min_booking_slots between 1 and 48),
  description           text,
  is_published          boolean not null default false, -- Owner's switch; checked in person before first publish
  created_at            timestamptz not null default now()
);
create index on venues (owner_id);
create index on venues (launch_area_id);

create table venue_photos (
  id            uuid primary key default gen_random_uuid(),
  venue_id      uuid not null references venues (id) on delete cascade,
  storage_path  text not null,                -- Supabase Storage object path
  sort_order    smallint not null default 0
);
create index on venue_photos (venue_id, sort_order);

-- Weekly opening hours. Several rows per weekday allowed (split shifts).
-- closes_at <= opens_at means the venue closes after midnight, on the next day.
create table opening_hours (
  id         uuid primary key default gen_random_uuid(),
  venue_id   uuid not null references venues (id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6),   -- 0 = Sunday, as extract(dow)
  opens_at   time not null check (extract(second from opens_at) = 0 and extract(minute from opens_at) in (0, 30)),
  closes_at  time not null check (extract(second from closes_at) = 0 and extract(minute from closes_at) in (0, 30))
);
create index on opening_hours (venue_id, weekday);

-- ---------------------------------------------------------------- tables

create table game_types (
  id    smallint generated always as identity primary key,
  name  text not null unique                   -- 'Snooker', 'Pool', '8-ball'
);

create table tables (
  id                   uuid primary key default gen_random_uuid(),
  venue_id             uuid not null references venues (id) on delete cascade,
  game_type_id         smallint not null references game_types (id),
  name                 text not null,                       -- 'Table 3'
  price_per_hour_lkr   integer not null check (price_per_hour_lkr >= 0),  -- whole rupees
  is_active            boolean not null default true,       -- inactive tables take no new requests
  sort_order           smallint not null default 0,
  unique (venue_id, name)
);

-- ---------------------------------------------------------------- booking

-- One row per Booking Request (pending, then confirmed / rejected / expired; a
-- confirmed row may later be cancelled by the Owner) and per Blocked Slot (status
-- 'blocked', no Player). A Booking is a row with status 'confirmed'. Slots are not rows: `during` covers a run of 30-minute Slots.
create type claim_status as enum ('pending', 'confirmed', 'rejected', 'expired', 'cancelled', 'blocked');

create table table_claims (
  id                    uuid primary key default gen_random_uuid(),
  table_id              uuid not null references tables (id) on delete cascade,
  during                tstzrange not null,
  status                claim_status not null,

  -- Booking Request only
  player_name           text,
  player_whatsapp       text check (player_whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  expires_at            timestamptz,          -- end of the Hold
  response_token_hash   bytea unique,         -- sha256 of the confirm/reject link token
  responded_at          timestamptz,
  cancelled_at          timestamptz,          -- when the Owner cancelled the Booking
  no_show               boolean not null default false,

  -- Blocked Slot only
  block_reason          text,

  created_at            timestamptz not null default now(),

  -- Ranges are [start, end), non-empty, on 30-minute boundaries. Colombo is UTC+5:30,
  -- so a local :00/:30 is also :00/:30 in UTC and the check can run on the raw value.
  constraint during_shape check (
    not isempty(during)
    and lower_inc(during) and not upper_inc(during)
    and not lower_inf(during) and not upper_inf(during)
    and extract(epoch from lower(during))::bigint % 1800 = 0
    and extract(epoch from upper(during))::bigint % 1800 = 0
  ),
  constraint request_or_block check (
    case when status = 'blocked' then
      player_name is null and player_whatsapp is null and expires_at is null
      and response_token_hash is null and no_show = false
    else
      player_name is not null and player_whatsapp is not null and expires_at is not null
    end
  ),
  constraint no_show_only_on_booking check (not no_show or status = 'confirmed'),

  -- A Hold lasts 30 minutes, cut short if the booking starts sooner. The app sets
  -- expires_at = least(now() + 30 min, lower(during)); this check backs it up.
  constraint hold_length check (
    expires_at is null
    or (expires_at <= lower(during) and expires_at <= created_at + interval '30 minutes')
  ),

  -- Only a Booking the Venue answered can be cancelled, and only cancelled rows
  -- carry a cancellation time. (confirmed -> cancelled is checked by the app.)
  constraint cancel_shape check (
    (status = 'cancelled') = (cancelled_at is not null)
    and (status <> 'cancelled' or responded_at is not null)
  ),

  -- The rule that stops double-booking: live claims on one Table may not overlap.
  -- Rejected, expired and cancelled rows are left out, so their Slots are free again.
  constraint no_overlap exclude using gist (table_id with =, during with &&)
    where (status in ('pending', 'confirmed', 'blocked'))
);
create index on table_claims (table_id, lower(during));
create index on table_claims (player_whatsapp) where player_whatsapp is not null;
create index on table_claims (expires_at) where status = 'pending';

-- Lazy Hold expiry. The app calls this with the Table's id in the same transaction,
-- just before inserting a new request; the cron sweep calls it with null.
create function expire_stale_requests(p_table_id uuid default null)
returns integer language sql as $$
  with expired as (
    update table_claims
       set status = 'expired'
     where status = 'pending'
       and expires_at <= now()
       and (p_table_id is null or table_id = p_table_id)
    returning 1
  )
  select count(*)::integer from expired;
$$;

-- ---------------------------------------------------------------- business

-- A Venue shows in search while it is published and its Owner's trial or paid period
-- has not run out (dates compared in Colombo time).
-- security_invoker keeps the view under the same row level security as its tables.
create view listed_venues with (security_invoker = true) as
select v.*
  from venues v
  join owners o on o.id = v.owner_id
  join launch_areas a on a.id = v.launch_area_id
 where v.is_published
   and a.is_live
   and greatest(o.trial_ends_at, coalesce(o.paid_until, o.trial_ends_at))
       >= (now() at time zone 'Asia/Colombo')::date;

-- Supabase exposes tables to browsers through its API; the app only talks to the
-- database from the server, so turn row level security on with no policies.
alter table launch_areas  enable row level security;
alter table owners        enable row level security;
alter table admins        enable row level security;
alter table venues        enable row level security;
alter table venue_photos  enable row level security;
alter table opening_hours enable row level security;
alter table game_types    enable row level security;
alter table tables        enable row level security;
alter table table_claims  enable row level security;
