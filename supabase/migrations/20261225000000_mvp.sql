-- ---------- Plusieurs ISBN par tome (réimpressions, jaquettes) ----------
create table volume_isbn (
  isbn13     text primary key check (is_isbn13(isbn13)),
  volume_id  bigint not null references volume on delete cascade,
  source_id  bigint references source,
  added_on   date not null default current_date    -- la BnF demande la date de récupération
);
create index on volume_isbn (volume_id);
insert into volume_isbn (isbn13, volume_id) select isbn13, id from volume where isbn13 is not null;
alter table volume drop column isbn13;
alter table volume_isbn enable row level security;
create policy public_read on volume_isbn for select using (true);
revoke all on volume_isbn from anon, authenticated;
grant select on volume_isbn to anon, authenticated;

create or replace function find_isbn(isbn text)
returns table (volume_id bigint, edition_id bigint, title text, edition_name text, number numeric, label text, owned boolean)
language sql stable security invoker set search_path = public as $$
  select v.id, v.edition_id, s.title, e.name, v.number, v.label,
    exists (select 1 from copy c where c.volume_id = v.id and c.user_id = auth.uid())
  from (
    select i.volume_id as id, 0 as rank from volume_isbn i where i.isbn13 = isbn
    union all
    select l.volume_id, 1 from isbn_link l where l.isbn13 = isbn and l.user_id = auth.uid()
  ) hit
  join volume v on v.id = hit.id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  order by hit.rank limit 1
$$;

-- ---------- Sorties ----------
create view my_releases with (security_invoker = true) as
select m.user_id, m.volume_id, m.edition_id, s.title, e.name as edition_name, v.number, v.label,
  m.qc_date, m.qc_date_status, m.upcoming, o.price_cents, o.url, o.retailer
from my_missing m
join volume v on v.id = m.volume_id
join edition e on e.id = m.edition_id
join series s on s.id = e.series_id
left join lateral (
  select f.price_cents, f.url, r.name as retailer from offer f join retailer r on r.id = f.retailer_id
  where f.volume_id = m.volume_id order by f.price_cents nulls last limit 1
) o on true
where m.qc_date is not null
  and (m.upcoming or m.qc_date >= (now() at time zone 'America/Toronto')::date - 90);
revoke all on my_releases from anon, authenticated;
grant select on my_releases to authenticated;

-- ---------- Import de sa propre collection, tout ou rien ----------
-- items : [{"edition": 1, "from": 1, "to": 49}, ...]. Renvoie le nombre de tomes ajoutés.
create function import_owned(items jsonb) returns integer
language sql security invoker set search_path = public as $$
  with added as (
    insert into copy (user_id, volume_id)
    select distinct auth.uid(), v.id
    from jsonb_to_recordset(items) as i(edition bigint, "from" numeric, "to" numeric)
    join volume v on v.edition_id = i.edition and v.number between i."from" and i."to"
    where not exists (select 1 from copy c where c.user_id = auth.uid() and c.volume_id = v.id)
    returning 1
  ) select count(*)::int from added
$$;

-- ---------- Alertes par courriel : seulement après un oui explicite (LCAP) ----------
create table alert_setting (
  user_id       uuid primary key references auth.users on delete cascade,
  enabled       boolean not null,
  consented_at  timestamptz,
  token         uuid not null unique default gen_random_uuid()
);
create table alert_sent (
  user_id    uuid not null references auth.users on delete cascade,
  volume_id  bigint not null references volume on delete cascade,
  sent_at    timestamptz not null default now(),
  primary key (user_id, volume_id)
);
alter table alert_setting enable row level security;
alter table alert_sent enable row level security;
create policy own_row on alert_setting for select to authenticated using (user_id = auth.uid());
revoke all on alert_setting, alert_sent from anon, authenticated;
grant select (user_id, enabled) on alert_setting to authenticated;

create function set_alerts(turn_on boolean) returns void
language sql security definer set search_path = public as $$
  insert into alert_setting (user_id, enabled, consented_at)
  values (auth.uid(), turn_on, case when turn_on then now() end)
  on conflict (user_id) do update set enabled = excluded.enabled,
    consented_at = case when turn_on and not alert_setting.enabled then now() else alert_setting.consented_at end
$$;

create function unsubscribe_alerts(unsubscribe_token uuid) returns void
language sql security definer set search_path = public as $$
  update alert_setting set enabled = false where token = unsubscribe_token
$$;

-- Une estimation ou une date au mois près ne déclenche jamais d'alerte.
-- La fenêtre de 14 jours rattrape une panne sans inonder de vieilles sorties.
create function due_alerts()
returns table (user_id uuid, email text, token uuid, items jsonb)
language sql stable security definer set search_path = public as $$
  select a.user_id, u.email::text, a.token,
    jsonb_agg(jsonb_build_object('volume_id', v.id, 'title', s.title, 'number', v.number, 'label', v.label,
      'edition_name', e.name, 'confirmed', m.qc_date_status = 'confirmed') order by s.title, v.number)
  from alert_setting a
  join auth.users u on u.id = a.user_id
  join follow f on f.user_id = a.user_id and f.notify
  join my_missing m on m.user_id = a.user_id and m.edition_id = f.edition_id
  join volume v on v.id = m.volume_id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  where a.enabled and u.email is not null
    and m.qc_date_status in ('confirmed', 'announced') and not m.upcoming
    and m.qc_date >= greatest((now() at time zone 'America/Toronto')::date - 14, (a.consented_at at time zone 'America/Toronto')::date)
    and not exists (select 1 from alert_sent x where x.user_id = a.user_id and x.volume_id = v.id)
  group by a.user_id, u.email, a.token
$$;

create function mark_alerts_sent(target uuid, volumes bigint[]) returns void
language sql security definer set search_path = public as $$
  insert into alert_sent (user_id, volume_id) select target, unnest(volumes) on conflict do nothing
$$;

-- ---------- Suppression du compte : les clés étrangères effacent tout le reste ----------
create function delete_my_account() returns void
language sql security definer set search_path = public as $$
  delete from auth.users where id = auth.uid()
$$;

revoke execute on function import_owned(jsonb), set_alerts(boolean), unsubscribe_alerts(uuid), due_alerts(),
  mark_alerts_sent(uuid, bigint[]), delete_my_account() from public, anon, authenticated;
grant execute on function import_owned(jsonb), set_alerts(boolean), delete_my_account() to authenticated;
grant execute on function unsubscribe_alerts(uuid) to anon, authenticated;
grant execute on function due_alerts(), mark_alerts_sent(uuid, bigint[]) to service_role;
