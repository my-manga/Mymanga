-- Dates et prix d'une librairie partenaire, reçus par ISBN.
create function save_retail(partner text, site text, items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  src bigint; shop bigint; dates integer; prices integer; unknown integer;
  today date := (now() at time zone 'America/Toronto')::date;
begin
  insert into source (name, kind) values (partner, 'partner') on conflict (name) do update set kind = 'partner' returning id into src;
  insert into retailer (name, url) values (partner, site) on conflict (name) do update set url = excluded.url returning id into shop;

  create temp table feed on commit drop as
  select i.isbn, x.volume_id, i.day, i.price, coalesce(x.isbn13 = b.isbn13, false) as main
  from (select distinct on (isbn) * from jsonb_to_recordset(items) as r(isbn text, day date, price integer) order by isbn, day nulls last) i
  left join volume_isbn x on x.isbn13 = i.isbn left join best_isbn b on b.volume_id = x.volume_id;
  select count(*) into unknown from feed where volume_id is null;

  -- Plusieurs ISBN pour un tome : la date est celle de la première version, le prix celui de l'ISBN qu'on propose à l'achat.
  insert into release_date (volume_id, territory, source_id, released_on, precision, confirmed)
  select volume_id, 'QC', src, min(day), 'day', min(day) <= today from feed where volume_id is not null and day is not null group by volume_id
  on conflict (volume_id, territory, source_id) do update set released_on = excluded.released_on, confirmed = excluded.confirmed, observed_at = now();
  get diagnostics dates = row_count;

  insert into offer (volume_id, retailer_id, price_cents, url)
  select volume_id, shop, price, site || '/ISBN/' || isbn || '/' from feed where main and price is not null
  on conflict (volume_id, retailer_id) do update set price_cents = excluded.price_cents, url = excluded.url, checked_at = now();
  get diagnostics prices = row_count;
  drop table feed;
  return jsonb_build_object('dates', dates, 'prix', prices, 'inconnus', unknown);
end $$;
revoke execute on function save_retail(text, text, jsonb) from public, anon, authenticated;
grant execute on function save_retail(text, text, jsonb) to service_role;

-- Le prix dans la liste d'achats. Après 60 jours sans nouvelles, on ne l'affiche plus.
create or replace view my_wants with (security_invoker = true) as
select distinct on (m.user_id, m.edition_id) m.user_id, m.edition_id, s.title, e.name as edition_name,
  m.volume_id, v.number, v.label, b.isbn13, count(*) over (partition by m.user_id, m.edition_id)::int as missing,
  exists (select 1 from copy c join volume o on o.id = c.volume_id where c.user_id = m.user_id and o.edition_id = m.edition_id) as started,
  (select f.price_cents from offer f join retailer r on r.id = f.retailer_id
    where f.volume_id = m.volume_id and r.name = 'leslibraires.ca' and f.checked_at > now() - interval '60 days') as price_cents
from my_missing m
join volume v on v.id = m.volume_id
join edition e on e.id = m.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = m.volume_id
where not coalesce(m.upcoming, false)
order by m.user_id, m.edition_id, v.number nulls last, v.id;
