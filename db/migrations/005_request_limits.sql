-- Stops one person from holding many times at once. See docs/data-model.md.

-- Where a request came from. Kept only while the request waits for an answer.
alter table table_claims add column player_ip inet;
create index on table_claims (player_whatsapp) where status = 'pending';

create function forget_player_ip() returns trigger language plpgsql as $$
begin
  if new.status <> 'pending' then
    new.player_ip := null;
  end if;
  return new;
end;
$$;
create trigger forget_player_ip before insert or update on table_claims
  for each row execute function forget_player_ip();

-- One home or phone has a whole /64 of IPv6 addresses, so those count as one connection.
create function connection_of(p_ip inet) returns inet language sql immutable as $$
  select case when family(p_ip) = 6 then network(set_masklen(p_ip, 64))::inet else p_ip end;
$$;

-- Which limit a new request would break: 'number' (3 waiting), 'connection' (10 waiting), or
-- null for neither. The connection limit is higher because mobile networks put many people
-- behind one address. Call it in the transaction that adds the request: the locks make
-- requests from the same person wait their turn, so they can't all slip in together.
create function request_limit_reached(p_whatsapp text, p_ip inet)
returns text language plpgsql as $$
begin
  perform pg_advisory_xact_lock(1, hashtext(p_whatsapp));
  if (select count(*) from table_claims
       where status = 'pending' and expires_at > now() and player_whatsapp = p_whatsapp) >= 3
  then
    return 'number';
  end if;

  if p_ip is not null then
    perform pg_advisory_xact_lock(2, hashtext(connection_of(p_ip)::text));
    if (select count(*) from table_claims
         where status = 'pending' and expires_at > now()
           and connection_of(player_ip) = connection_of(p_ip)) >= 10
    then
      return 'connection';
    end if;
  end if;
  return null;
end;
$$;
