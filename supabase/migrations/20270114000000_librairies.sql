-- Dates et prix relevés une fois par semaine chez deux librairies du Québec, par ISBN.
-- Archambault donne le mois; la Librairie du Portage donne un jour, qui est parfois celui d'une sortie reportée.
-- Le jour n'est donc gardé que si Archambault donne le même mois.

-- Une version (collector, limitée) a sa propre sortie : la mettre sur le tome fausserait la date de l'édition standard.
alter table variant
  add column qc_date date,
  add column qc_precision text check (qc_precision in ('day', 'month')),
  add column qc_price_cents integer check (qc_price_cents > 0),
  add column qc_from text,
  add column qc_checked_at timestamptz,
  add check ((qc_date is null) = (qc_precision is null));

create table shop_reading (
  isbn13     text primary key check (is_isbn13(isbn13)),
  checked_at timestamptz not null default now()
);
-- Un site qui bloque n'est plus lu tant que la ligne reste ici. Pour reprendre : la supprimer.
create table shop_stopped (
  shop       text primary key,
  reason     text not null,
  stopped_at timestamptz not null default now()
);
alter table shop_reading enable row level security;
alter table shop_stopped enable row level security;
revoke all on shop_reading, shop_stopped from anon, authenticated;

-- Deux ISBN à la fois, chacun une fois par semaine, jamais deux lots en moins de quatre minutes.
create function claim_shop_isbns() returns jsonb
language plpgsql security definer set search_path = public as $$
declare picked text[]; today date := (now() at time zone 'America/Toronto')::date;
begin
  perform pg_advisory_xact_lock(hashtext('claim_shop_isbns'));
  if exists (select 1 from shop_reading where checked_at > now() - interval '4 minutes') then return '{"isbns": [], "stopped": []}'; end if;
  with wanted as (
    select b.isbn13, i.listed_on, v.edition_id
    from best_isbn b join volume_isbn i on i.isbn13 = b.isbn13 join volume v on v.id = b.volume_id
    where exists (select 1 from release_date r join source s on s.id = r.source_id where r.volume_id = v.id and r.territory = 'QC'
        and s.name in ('Archambault', 'Librairie du Portage') and r.released_on > today - 120)
      or (i.listed_on > today - 180 and not exists (select 1 from release_date r where r.volume_id = v.id and r.territory = 'QC' and r.confirmed and r.precision = 'day'))
    union all
    select x.isbn13, x.qc_date, v.edition_id from variant x join volume v on v.id = x.volume_id
    where x.proposed_by is null and x.isbn13 is not null and x.qc_date > today - 120
  )
  select array_agg(isbn13) into picked from (
    select w.isbn13 from wanted w left join shop_reading c on c.isbn13 = w.isbn13
    where c.checked_at is null or c.checked_at < now() - interval '5 days'
    group by w.isbn13
    order by bool_or(exists (select 1 from follow f where f.edition_id = w.edition_id)) desc, max(w.listed_on) desc nulls last, w.isbn13 limit 2) x;
  insert into shop_reading (isbn13) select unnest(picked) on conflict (isbn13) do update set checked_at = now();
  return jsonb_build_object('isbns', coalesce(to_jsonb(picked), '[]'), 'stopped', (select coalesce(jsonb_agg(shop), '[]') from shop_stopped));
end $$;

create function stop_shop(shop text, reason text) returns void
language sql security definer set search_path = public as $$
  insert into shop_stopped (shop, reason) values (stop_shop.shop, left(stop_shop.reason, 200)) on conflict do nothing
$$;

create function save_shop(partner text, site text, items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  src bigint; store bigint; dates integer; prices integer; versions integer; unknown integer;
  today date := (now() at time zone 'America/Toronto')::date;
begin
  insert into source (name, kind) values (partner, 'web') on conflict (name) do update set kind = 'web' returning id into src;
  insert into retailer (name, url) values (partner, site) on conflict (name) do update set url = excluded.url returning id into store;

  create temp table feed on commit drop as
  select i.*, x.volume_id, y.id as variant_id, coalesce(x.isbn13 = b.isbn13, false) as main
  from (select distinct on (isbn) * from jsonb_to_recordset(items) as r(isbn text, day date, precision text, price integer) order by isbn) i
  left join variant y on y.isbn13 = i.isbn and y.proposed_by is null
  left join volume_isbn x on x.isbn13 = i.isbn and y.id is null
  left join best_isbn b on b.volume_id = x.volume_id;
  select count(*) into unknown from feed where volume_id is null and variant_id is null;

  insert into release_date (volume_id, territory, source_id, released_on, precision, confirmed)
  select f.volume_id, 'QC', src, f.day, f.precision, f.precision = 'day' and f.day <= today
  from feed f
  where f.main and f.day is not null
    -- Loin de l'année de parution, c'est le retour en stock d'un vieux tome, pas sa sortie.
    and abs(extract(year from f.day) - coalesce((select min(y.published_year) from volume_isbn y where y.volume_id = f.volume_id), extract(year from f.day))) <= 1
    -- Un jour déjà confirmé ailleurs ne change pas au gré des lectures.
    and not exists (select 1 from release_date r where r.volume_id = f.volume_id and r.territory = 'QC' and r.source_id <> src
      and r.confirmed and r.precision = 'day' and f.precision = 'day' and r.released_on <> f.day)
    and (partner <> 'Librairie du Portage' or exists (select 1 from release_date r join source s on s.id = r.source_id
      where r.volume_id = f.volume_id and r.territory = 'QC' and s.name = 'Archambault' and date_trunc('month', r.released_on) = date_trunc('month', f.day)))
  on conflict (volume_id, territory, source_id) do update
    set released_on = excluded.released_on, precision = excluded.precision, confirmed = excluded.confirmed, observed_at = now();
  get diagnostics dates = row_count;
  -- Sortie reportée depuis : le jour de l'autre librairie ne tient plus.
  if partner = 'Archambault' then
    delete from release_date r using source s, feed f
    where s.id = r.source_id and s.name = 'Librairie du Portage' and r.volume_id = f.volume_id and r.territory = 'QC'
      and f.main and f.day is not null and date_trunc('month', r.released_on) <> date_trunc('month', f.day);
  end if;

  insert into offer (volume_id, retailer_id, price_cents, url)
  select volume_id, store, price, site from feed where main and price is not null
  on conflict (volume_id, retailer_id) do update set price_cents = excluded.price_cents, url = excluded.url, checked_at = now();
  get diagnostics prices = row_count;

  -- Même règle : le jour précise le mois annoncé, il ne le contredit pas.
  update variant x set
    qc_date = case when k.keep then x.qc_date else f.day end,
    qc_precision = case when k.keep then x.qc_precision else f.precision end,
    qc_price_cents = coalesce(f.price, x.qc_price_cents), qc_from = partner, qc_checked_at = now()
  from feed f join variant o on o.id = f.variant_id
  cross join lateral (select f.day is null
    or (partner = 'Librairie du Portage' and date_trunc('month', f.day) is distinct from date_trunc('month', o.qc_date))
    or (f.precision = 'month' and o.qc_precision = 'day' and date_trunc('month', f.day) = date_trunc('month', o.qc_date)) as keep) k
  where x.id = f.variant_id;
  get diagnostics versions = row_count;
  drop table feed;
  return jsonb_build_object('dates', dates, 'prix', prices, 'versions', versions, 'inconnus', unknown);
end $$;
revoke execute on function claim_shop_isbns(), stop_shop(text, text), save_shop(text, text, jsonb) from public, anon, authenticated;
grant execute on function claim_shop_isbns(), stop_shop(text, text), save_shop(text, text, jsonb) to service_role;

-- L'ordre des prix, à un seul endroit : la librairie où on envoie acheter, le distributeur, puis les deux autres.
create view best_price with (security_invoker = true) as
select distinct on (f.volume_id) f.volume_id, f.price_cents, r.name as price_from
from offer f join retailer r on r.id = f.retailer_id
where f.price_cents is not null and f.checked_at > now() - interval '60 days'
  and r.name in ('leslibraires.ca', 'Interforum Canada', 'Archambault', 'Librairie du Portage')
order by f.volume_id, array_position(array['leslibraires.ca', 'Interforum Canada', 'Archambault', 'Librairie du Portage'], r.name);
revoke all on best_price from anon, authenticated;
grant select on best_price to anon, authenticated;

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
left join best_price p on p.volume_id = m.volume_id
where not coalesce(m.upcoming, false)
order by m.user_id, m.edition_id, v.number nulls last, v.id;

create or replace function wish_list(who uuid)
returns table (volume_id bigint, edition_id bigint, title text, edition_name text, number numeric, label text, isbn13 text,
  price_cents int, price_from text, created_at timestamptz, variant_id bigint, variant_name text)
language sql stable security invoker set search_path = public as $$
  select v.id, v.edition_id, s.title, e.name, v.number, v.label, coalesce(w.isbn13, b.isbn13),
    case when w.variant_id is null then p.price_cents else w.price_cents end, case when w.variant_id is null then p.price_from else w.price_from end,
    w.created_at, w.variant_id, w.name
  from (
    select w.volume_id, null::bigint as variant_id, null::text as name, null::text as isbn13, w.created_at, null::int as price_cents, null::text as price_from from wish w
    where w.user_id = who and not exists (select 1 from copy c where c.volume_id = w.volume_id and c.user_id = who)
    union all
    select x.volume_id, x.id, x.name, x.isbn13, w.created_at,
      case when x.qc_checked_at > now() - interval '60 days' then x.qc_price_cents end, x.qc_from from variant_wish w join variant x on x.id = w.variant_id
    where w.user_id = who and not exists (select 1 from copy c where c.variant_id = x.id and c.user_id = who)
  ) w
  join volume v on v.id = w.volume_id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  left join best_isbn b on b.volume_id = v.id
  left join best_price p on p.volume_id = v.id
$$;
