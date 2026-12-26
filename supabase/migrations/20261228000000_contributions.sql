-- Ce que les utilisateurs savent avant la BnF : un tome plus récent, une date d'ici, une série absente.
create table release_note (                       -- la date que chacun a notée
  user_id      uuid not null references auth.users on delete cascade,
  volume_id    bigint not null references volume on delete cascade,
  released_on  date not null check (released_on between '1980-01-01' and '2100-01-01'),
  primary key (user_id, volume_id)
);
create index on release_note (volume_id);
alter table release_note enable row level security;
create policy own_rows on release_note to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on release_note from anon, authenticated;
grant select, insert, update, delete on release_note to authenticated;
grant select on release_note to anon;             -- volume_qc est lisible sans compte; aucune ligne ne passe

create table volume_added (                       -- qui a ajouté quoi, pour corriger un abus
  volume_id  bigint primary key references volume on delete cascade,
  user_id    uuid references auth.users on delete set null,
  added_at   timestamptz not null default now()
);
create table series_request (
  user_id     uuid not null references auth.users on delete cascade,
  title       text not null check (char_length(title) between 2 and 80),
  created_at  timestamptz not null default now(),
  primary key (user_id, title)
);
alter table volume_added enable row level security;    -- écrites par les fonctions seulement
alter table series_request enable row level security;
revoke all on volume_added, series_request from anon, authenticated;

-- Seulement le tome qui suit le dernier : personne ne peut remplir le catalogue de numéros inventés.
create function add_next_volume(edition bigint, expected integer) returns bigint
language plpgsql security definer set search_path = public as $$
declare last numeric; new_id bigint;
begin
  if auth.uid() is null then raise exception 'connexion requise'; end if;
  perform 1 from edition e where e.id = add_next_volume.edition for update;
  select floor(max(number)) into last from volume v where v.edition_id = add_next_volume.edition;
  -- Double clic, ou quelqu'un d'autre l'a ajouté entre-temps : on renvoie le tome existant.
  select v.id into new_id from volume v where v.edition_id = add_next_volume.edition and v.number = expected;
  if new_id is not null then return new_id; end if;
  if last is null or expected <> last + 1 then raise exception 'tome inattendu'; end if;
  if (select count(*) from volume_added a join volume v on v.id = a.volume_id
      where a.user_id = auth.uid() and v.edition_id = add_next_volume.edition and a.added_at > now() - interval '30 days') >= 3
    or (select count(*) from volume_added a where a.user_id = auth.uid() and a.added_at > now() - interval '30 days') >= 40
  then raise exception 'limite atteinte' using errcode = 'P0001', hint = 'limite'; end if;
  insert into volume (edition_id, number) values (add_next_volume.edition, expected) returning id into new_id;
  insert into volume_added (volume_id, user_id) values (new_id, auth.uid());
  return new_id;
end $$;

create function request_series(wanted text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'connexion requise'; end if;
  if (select count(*) from series_request where user_id = auth.uid()) >= 50 then raise exception 'limite atteinte' using hint = 'limite'; end if;
  insert into series_request (user_id, title) values (auth.uid(), wanted) on conflict do nothing;
end $$;

-- Deux comptes qui notent la même date la partagent avec tout le monde, marquée « à confirmer ».
create function share_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare vol bigint := coalesce(new.volume_id, old.volume_id); src bigint; agreed date;
begin
  insert into source (name, kind) values ('Communauté', 'web') on conflict (name) do nothing;
  select id into src from source where name = 'Communauté';
  select released_on into agreed from release_note where volume_id = vol
  group by released_on having count(*) >= 2 order by count(*) desc, released_on desc limit 1;
  if agreed is null then
    delete from release_date where volume_id = vol and source_id = src;
  elsif exists (select 1 from volume where id = vol) then
    insert into release_date (volume_id, territory, source_id, released_on) values (vol, 'QC', src, agreed)
    on conflict (volume_id, territory, source_id) do update set released_on = excluded.released_on, observed_at = now();
  end if;
  return null;
end $$;
create trigger share_release after insert or update or delete on release_note for each row execute function share_release();

revoke execute on function add_next_volume(bigint, integer), request_series(text), share_release() from public, anon, authenticated;
grant execute on function add_next_volume(bigint, integer), request_series(text) to authenticated;

-- Ma date passe avant tout, sauf une date confirmée au catalogue.
create or replace view volume_qc with (security_invoker = true) as
with by_pub as (
  select publisher_id, percentile_cont(0.5) within group (order by days) as d
  from qc_lag group by 1 having count(*) >= 5
), overall as (
  select percentile_cont(0.5) within group (order by days) as d from qc_lag
), dated as (
select v.id as volume_id, v.edition_id,
  case when n.volume_id is not null and not (q.volume_id is not null and q.confirmed and q.precision = 'day') then n.released_on
       else coalesce(q.released_on, f.released_on + round(coalesce(p.d, o.d))::int) end as qc_date,
  case when n.volume_id is not null and not (q.volume_id is not null and q.confirmed and q.precision = 'day') then 'mine'
       when q.volume_id is not null then
         case when q.precision = 'month' then 'month'
              when q.confirmed then 'confirmed' else 'announced' end
       when f.volume_id is not null and coalesce(p.d, o.d) is not null then 'estimated'
       else 'unknown' end as qc_date_status
from volume v
join edition e on e.id = v.edition_id
cross join overall o
left join by_pub p on p.publisher_id = e.publisher_id
left join best_date q on q.volume_id = v.id and q.territory = 'QC'
left join best_date f on f.volume_id = v.id and f.territory = 'FR'
left join release_note n on n.volume_id = v.id and n.user_id = auth.uid()
)
select *,
  coalesce(case when qc_date_status = 'month' then (qc_date + interval '1 month')::date else qc_date end
           > (now() at time zone 'America/Toronto')::date, false) as upcoming
from dated;
