-- Notifications sur l'appareil : les mêmes nouvelles que la cloche, une seule fois chacune.

-- La cloche lisait seulement mes alertes ; l'envoi a besoin de celles de tout le monde. Même règle, une seule définition.
-- security_invoker : un compte n'y voit toujours que ses propres lignes.
create view user_alerts with (security_invoker = true) as
with day as (select (now() at time zone 'America/Toronto')::date as today),
lacking as (
  select m.user_id, m.volume_id, m.edition_id, m.qc_date, m.qc_date_status, m.upcoming
  from my_missing m join follow f on f.user_id = m.user_id and f.edition_id = m.edition_id
  where f.notify
), sorted as (
  select l.*, i.added_at, d.dated_at,
    case when l.qc_date_status in ('confirmed', 'announced', 'mine') and not l.upcoming then case when l.qc_date >= day.today - 45 then 'sorti' end
         when l.qc_date_status in ('confirmed', 'announced', 'month') and l.upcoming then 'date'
         when l.qc_date_status in ('unknown', 'estimated') and i.listed_on between day.today - 60 and day.today then 'paru' end as kind
  from lacking l cross join day
  left join lateral (
    select min(listed_on) as listed_on, min(added_at) as added_at from volume_isbn where volume_id = l.volume_id
    -- La réimpression d'un vieux tome n'est pas une nouvelle.
    having coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
  ) i on true
  left join lateral (select min(dated_at) as dated_at from release_date r where r.volume_id = l.volume_id and r.territory = 'QC' and r.released_on = l.qc_date) d on true
), timed as (
  select *, case kind when 'sorti' then greatest(qc_date::timestamp at time zone 'America/Toronto', dated_at)
    when 'date' then dated_at else added_at end as happened_at
  from sorted where kind is not null
)
select t.volume_id, t.edition_id, s.title, e.name as edition_name, v.number, v.label, b.isbn13, t.kind, t.qc_date, t.qc_date_status, t.happened_at,
  t.happened_at > coalesce((select seen_at from alert_seen x where x.user_id = t.user_id), '-infinity') as fresh, t.user_id
from timed t
join volume v on v.id = t.volume_id
join edition e on e.id = t.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = t.volume_id;
revoke all on user_alerts from anon, authenticated;
grant select on user_alerts to authenticated;

create or replace view my_alerts with (security_invoker = true) as
select volume_id, edition_id, title, edition_name, number, label, isbn13, kind, qc_date, qc_date_status, happened_at, fresh
from user_alerts where user_id = auth.uid();

-- La paire de clés du site, créée par la fonction d'envoi à son premier passage.
create table push_key (
  only_one    boolean primary key default true check (only_one),
  public_key  text not null,
  private_key jsonb not null
);
create table push_device (
  -- Seulement les vrais services de notifications : la fonction d'envoi appelle cette adresse.
  endpoint   text primary key check (length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  user_id    uuid not null references auth.users on delete cascade,
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}=?$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{22}(==)?$'),
  greeted    boolean not null default false,
  created_at timestamptz not null default now()
);
create index push_device_user on push_device (user_id);
create table push_sent (
  user_id   uuid not null references auth.users on delete cascade,
  volume_id bigint not null references volume on delete cascade,
  kind      text not null,
  sent_at   timestamptz not null default now(),
  primary key (user_id, volume_id, kind)
);
create index push_sent_volume on push_sent (volume_id);
alter table push_key enable row level security;
alter table push_device enable row level security;
alter table push_sent enable row level security;
revoke all on push_key, push_device, push_sent from anon, authenticated;

create function push_public_key() returns text
language sql stable security definer set search_path = public as $$ select public_key from push_key $$;

create function push_keys(new_public text default null, new_private jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if new_public is not null then
    insert into push_key (public_key, private_key) values (new_public, new_private) on conflict do nothing;
  end if;
  return (select jsonb_build_object('public', public_key, 'private', private_key) from push_key);
end $$;

-- Un appareil suit le dernier compte qui s'y est connecté. Dix par compte, les plus récents.
create function save_device(device_endpoint text, device_p256dh text, device_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  insert into push_device (endpoint, user_id, p256dh, auth) values (device_endpoint, auth.uid(), device_p256dh, device_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, greeted = false, created_at = now();
  delete from push_device where user_id = auth.uid() and endpoint not in (
    select endpoint from push_device where user_id = auth.uid() order by created_at desc, endpoint = device_endpoint desc limit 10);
end $$;

create function remove_device(device_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_device where endpoint = device_endpoint and user_id = auth.uid()
$$;

-- Réserve ce qui reste à envoyer : deux passages en même temps n'envoient rien en double.
-- Rien avant 9 h ni après 21 h, sauf le mot de bienvenue. Rien d'antérieur à l'activation, ni de déjà lu dans l'app.
create function claim_pushes(moment timestamptz default now()) returns jsonb
language sql security definer set search_path = public as $$
  with hello as (
    update push_device set greeted = true where not greeted returning user_id, endpoint, p256dh, auth
  ), claimed as (
    insert into push_sent (user_id, volume_id, kind)
    select a.user_id, a.volume_id, a.kind from user_alerts a
    join (select user_id, min(created_at) as since from push_device group by user_id) d on d.user_id = a.user_id
    where extract(hour from moment at time zone 'America/Toronto') between 9 and 20 and a.fresh and a.happened_at > d.since
    on conflict do nothing returning user_id, volume_id, kind
  )
  select coalesce(jsonb_agg(x), '[]') from (
    select user_id, jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) as devices, '[]'::jsonb as items
    from hello group by user_id
    union all
    select c.user_id,
      (select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth)) from push_device p where p.user_id = c.user_id),
      jsonb_agg(jsonb_build_object('volume_id', a.volume_id, 'title', a.title, 'edition_name', a.edition_name, 'number', a.number, 'label', a.label,
        'kind', a.kind, 'qc_date', a.qc_date, 'qc_date_status', a.qc_date_status) order by a.title, a.number)
    from claimed c join user_alerts a on a.user_id = c.user_id and a.volume_id = c.volume_id and a.kind = c.kind
    group by c.user_id
  ) x
$$;

-- Aucun appareil joint : on réessaiera au prochain passage.
create function retry_pushes(target uuid, volumes bigint[]) returns void
language sql security definer set search_path = public as $$
  delete from push_sent where user_id = target and volume_id = any(volumes) and sent_at > now() - interval '10 minutes'
$$;

create function drop_devices(endpoints text[]) returns void
language sql security definer set search_path = public as $$ delete from push_device where endpoint = any(endpoints) $$;

revoke execute on function push_public_key(), push_keys(text, jsonb), save_device(text, text, text), remove_device(text), claim_pushes(timestamptz),
  retry_pushes(uuid, bigint[]), drop_devices(text[]) from public, anon, authenticated;
grant execute on function push_public_key(), save_device(text, text, text), remove_device(text) to authenticated;
grant execute on function push_keys(text, jsonb), claim_pushes(timestamptz), retry_pushes(uuid, bigint[]), drop_devices(text[]) to service_role;
