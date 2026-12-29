-- A Venue gets a public page the first time it is really listed, which includes its Owner's
-- trial or Subscription being current. 002 looked only at approval and publishing.

create function owner_is_current(p_trial_ends_at date, p_paid_until date)
returns boolean language sql stable as $$
  select greatest(p_trial_ends_at, coalesce(p_paid_until, p_trial_ends_at))
         >= (now() at time zone 'Asia/Colombo')::date;
$$;

create or replace view listed_venues with (security_invoker = true) as
select v.*
  from venues v
  join owners o on o.id = v.owner_id
 where v.approved_at is not null
   and v.is_published
   and owner_is_current(o.trial_ends_at, o.paid_until);

create or replace function guard_venue_approval() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    -- Changing a detail that was checked withdraws the approval, unless the same update
    -- sets a new one.
    if new.approved_at is not distinct from old.approved_at
      and (new.name, new.address, new.town_id, new.lat, new.lng, new.booking_number)
          is distinct from (old.name, old.address, old.town_id, old.lat, old.lng, old.booking_number)
    then
      new.approved_at := null;
    end if;
    new.first_public_at := old.first_public_at; -- Once set, it stays.
  end if;

  if new.first_public_at is null and new.approved_at is not null and new.is_published
    and exists (select from owners o
                 where o.id = new.owner_id and owner_is_current(o.trial_ends_at, o.paid_until))
  then
    new.first_public_at := now();
  end if;
  return new;
end;
$$;

-- A payment can be what gets a Venue listed for the first time.
create function owner_dates_changed() returns trigger language plpgsql as $$
begin
  -- Changes nothing itself; it runs guard_venue_approval, which sets first_public_at.
  update venues set is_published = is_published
   where owner_id = new.id and first_public_at is null;
  return null;
end;
$$;
create trigger owner_dates_changed after update of trial_ends_at, paid_until on owners
  for each row execute function owner_dates_changed();
