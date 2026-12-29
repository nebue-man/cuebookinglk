-- Venues can be anywhere in Sri Lanka: Districts and Towns replace Launch Areas.
-- An admin's approval joins the Owner's publish switch in deciding what is listed.

create table districts (
  id    smallint generated always as identity primary key,
  name  text not null unique,
  slug  text not null unique
);

create table towns (
  id           integer generated always as identity primary key,
  district_id  smallint not null references districts (id),
  name         text not null,
  slug         text not null unique,
  unique (district_id, name)
);

insert into districts (name, slug)
select name, lower(replace(name, ' ', '-'))
from unnest(array[
  'Ampara', 'Anuradhapura', 'Badulla', 'Batticaloa', 'Colombo', 'Galle', 'Gampaha',
  'Hambantota', 'Jaffna', 'Kalutara', 'Kandy', 'Kegalle', 'Kilinochchi', 'Kurunegala',
  'Mannar', 'Matale', 'Matara', 'Monaragala', 'Mullaitivu', 'Nuwara Eliya', 'Polonnaruwa',
  'Puttalam', 'Ratnapura', 'Trincomalee', 'Vavuniya'
]) as name;

-- More Towns are added as Venues sign up.
insert into towns (district_id, name, slug)
select d.id, t.name, t.slug
from (values ('colombo', 'Colombo', 'colombo'), ('ratnapura', 'Balangoda', 'balangoda'))
  as t (district, name, slug)
join districts d on d.slug = t.district;

drop view listed_venues;

alter table venues
  add column town_id integer references towns (id),
  add column approved_at timestamptz,      -- set by an admin once the Venue is checked
  add column first_public_at timestamptz;  -- first time approved and published together; its page exists from then on

update venues v
   set town_id = t.id
  from launch_areas a
  join towns t on t.slug = a.slug
 where a.id = v.launch_area_id;

alter table venues alter column town_id set not null;
alter table venues drop column launch_area_id;
create index on venues (town_id);
drop table launch_areas;

-- An approval covers the details that were checked. Changing one of them withdraws it,
-- unless the same update sets a new approval.
create function guard_venue_approval() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE'
    and new.approved_at is not distinct from old.approved_at
    and (new.name, new.address, new.town_id, new.lat, new.lng, new.booking_number)
        is distinct from (old.name, old.address, old.town_id, old.lat, old.lng, old.booking_number)
  then
    new.approved_at := null;
  end if;

  if new.approved_at is not null and new.is_published then
    new.first_public_at := coalesce(new.first_public_at, now());
  end if;
  return new;
end;
$$;
create trigger guard_venue_approval before insert or update on venues
  for each row execute function guard_venue_approval();

-- A Listed Venue is approved, published, and its Owner's trial or paid period has not run
-- out (dates compared in Colombo time).
create view listed_venues with (security_invoker = true) as
select v.*
  from venues v
  join owners o on o.id = v.owner_id
 where v.approved_at is not null
   and v.is_published
   and greatest(o.trial_ends_at, coalesce(o.paid_until, o.trial_ends_at))
       >= (now() at time zone 'Asia/Colombo')::date;

alter table districts enable row level security;
alter table towns     enable row level security;
