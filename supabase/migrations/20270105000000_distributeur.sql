-- Un distributeur donne des dates et des prix du Québec, mais ne vend pas au public : shop_links = false, aucun lien d'achat.
drop function save_retail(text, text, jsonb);
create function save_retail(partner text, site text, items jsonb, shop_links boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  src bigint; shop bigint; dates integer; prices integer; unknown integer;
  today date := (now() at time zone 'America/Toronto')::date;
begin
  insert into source (name, kind) values (partner, case when shop_links then 'partner' else 'web' end) on conflict (name) do update set kind = excluded.kind returning id into src;
  insert into retailer (name, url) values (partner, site) on conflict (name) do update set url = excluded.url returning id into shop;

  create temp table feed on commit drop as
  select i.isbn, x.volume_id, i.day, i.price, coalesce(x.isbn13 = b.isbn13, false) as main
  from (select distinct on (isbn) * from jsonb_to_recordset(items) as r(isbn text, day date, price integer) order by isbn, day nulls last) i
  left join volume_isbn x on x.isbn13 = i.isbn left join best_isbn b on b.volume_id = x.volume_id;
  select count(*) into unknown from feed where volume_id is null;

  -- Plusieurs ISBN pour un tome : la date est celle de la première version, le prix celui de l'ISBN qu'on propose à l'achat.
  insert into release_date (volume_id, territory, source_id, released_on, precision, confirmed)
  select volume_id, 'QC', src, min(day), 'day', min(day) <= today from feed where volume_id is not null and day is not null
  -- Loin de l'année de parution, c'est le retour en stock d'un vieux tome, pas sa sortie.
    and abs(extract(year from day) - coalesce((select min(y.published_year) from volume_isbn y where y.volume_id = feed.volume_id), extract(year from day))) <= 1
  group by volume_id
  on conflict (volume_id, territory, source_id) do update set released_on = excluded.released_on, confirmed = excluded.confirmed, observed_at = now();
  get diagnostics dates = row_count;

  insert into offer (volume_id, retailer_id, price_cents, url)
  select volume_id, shop, price, case when shop_links then site || '/ISBN/' || isbn || '/' else site end from feed where main and price is not null
  on conflict (volume_id, retailer_id) do update set price_cents = excluded.price_cents, url = excluded.url, checked_at = now();
  get diagnostics prices = row_count;
  drop table feed;
  return jsonb_build_object('dates', dates, 'prix', prices, 'inconnus', unknown);
end $$;
revoke execute on function save_retail(text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function save_retail(text, text, jsonb, boolean) to service_role;

-- Lecture lente des listes d'Interforum Canada : une page aux deux heures.
-- En alternance, les trois premières pages (nouveautés), puis la suite de la liste, relue au complet en 40 jours environ.
create table listing_turn (
  only_row boolean primary key default true check (only_row),
  turn     integer not null default 1,
  deep     integer not null default 1,
  ran_at   timestamptz not null default now()
);
alter table listing_turn enable row level security;
revoke all on listing_turn from anon, authenticated;

create function claim_listing() returns integer language sql security definer set search_path = public as $$
  insert into listing_turn as l default values
  on conflict (only_row) do update set turn = l.turn + 1, deep = l.deep + (l.turn + 1) % 2, ran_at = now()
  where l.ran_at < now() - interval '2 hours'
  returning case when turn % 2 = 1 then 3 + deep else 1 + (turn / 2) % 3 end
$$;
create function restart_listing() returns void language sql security definer set search_path = public as $$
  update listing_turn set deep = 0
$$;
revoke execute on function claim_listing(), restart_listing() from public, anon, authenticated;
grant execute on function claim_listing(), restart_listing() to service_role;

-- Le prix de la librairie d'abord, sinon celui du distributeur, toujours avec sa provenance.
create or replace view my_wants with (security_invoker = true) as
select distinct on (m.user_id, m.edition_id) m.user_id, m.edition_id, s.title, e.name as edition_name,
  m.volume_id, v.number, v.label, b.isbn13, count(*) over (partition by m.user_id, m.edition_id)::int as missing,
  exists (select 1 from copy c join volume o on o.id = c.volume_id where c.user_id = m.user_id and o.edition_id = m.edition_id) as started,
  p.price_cents, p.price_from
from my_missing m
join volume v on v.id = m.volume_id
join edition e on e.id = m.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = m.volume_id
left join lateral (
  select f.price_cents, r.name as price_from from offer f join retailer r on r.id = f.retailer_id
  where f.volume_id = m.volume_id and f.price_cents is not null and r.name in ('leslibraires.ca', 'Interforum Canada') and f.checked_at > now() - interval '60 days'
  order by r.name = 'leslibraires.ca' desc limit 1
) p on true
where not coalesce(m.upcoming, false)
order by m.user_id, m.edition_id, v.number nulls last, v.id;
