-- Fiche du tome : ce que la BnF en dit, et la note qu'on lui donne.
alter table volume_isbn
  add column pages smallint, add column height_cm smallint, add column authors text[], add column min_age smallint,
  add column detailed_at timestamptz;

create table rating (
  user_id    uuid not null references auth.users on delete cascade,
  volume_id  bigint not null references volume,
  stars      smallint not null check (stars between 1 and 5),
  primary key (user_id, volume_id)
);
alter table rating enable row level security;
create policy own_rows on rating to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on rating from anon, authenticated;
grant select, insert, update, delete on rating to authenticated;

-- Mise à jour automatique du catalogue (supabase/functions/catalogue). Réservé au serveur.
create table edition_check (                       -- une édition est vérifiée au plus une fois par jour
  edition_id bigint primary key references edition on delete cascade,
  tried_at   timestamptz not null default now()
);
alter table edition_check enable row level security;
revoke all on edition_check from anon, authenticated;

-- Réserver avant de chercher : appeler la fonction en boucle ne peut pas harceler la BnF.
create function claim_editions(wanted integer)
returns table (id bigint, title text, publisher text, top integer, with_isbn integer[], price numeric)
language sql security definer set search_path = public as $$
  with due as (
    select e.id from edition e left join edition_check k on k.edition_id = e.id
    where e.language = 'fr' and (k.tried_at is null or k.tried_at < now() - interval '20 hours')
      and exists (select 1 from volume v join volume_isbn i on i.volume_id = v.id
                  where v.edition_id = e.id and i.published_year >= extract(year from now()) - 3)
    order by k.tried_at nulls first, e.id limit least(wanted, 20)
  ), claimed as (
    insert into edition_check (edition_id) select due.id from due
    on conflict (edition_id) do update set tried_at = now() where edition_check.tried_at < now() - interval '20 hours'
    returning edition_id
  )
  select e.id, s.title, p.name, floor(max(v.number))::int,
    coalesce(array_agg(distinct v.number::int) filter (where i.isbn13 is not null and v.number = floor(v.number)), '{}'),
    percentile_disc(0.5) within group (order by i.list_price_eur)
  from claimed c join edition e on e.id = c.edition_id join series s on s.id = e.series_id join publisher p on p.id = e.publisher_id
  join volume v on v.edition_id = e.id and v.number is not null left join volume_isbn i on i.volume_id = v.id
  group by e.id, s.title, p.name
$$;

-- Le tome 12 sans le 11 : le 11 existe forcément, il attend son ISBN.
create function add_releases(items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  bnf bigint;
  added integer;
begin
  insert into source (name, kind) values ('Bibliothèque nationale de France', 'feed') on conflict (name) do update set kind = 'feed' returning id into bnf;
  insert into volume (edition_id, number)
  select x.edition, n from (
    select i.edition, max(i.number) as last, (select coalesce(max(floor(v.number)), 0)::int from volume v where v.edition_id = i.edition) as top
    from jsonb_to_recordset(items) as i(edition bigint, number integer) group by i.edition) x
  cross join lateral generate_series(x.top + 1, least(x.last, x.top + 3)) n
  on conflict (edition_id, number) do nothing;
  insert into volume_isbn (isbn13, volume_id, source_id, published_year, list_price_eur, listed_on)
  select i.isbn, v.id, bnf, i.year, i.price, i.listed
  from jsonb_to_recordset(items) as i(edition bigint, number integer, isbn text, year integer, price numeric, listed date)
  join volume v on v.edition_id = i.edition and v.number = i.number
  on conflict (isbn13) do nothing;
  get diagnostics added = row_count;
  return added;
end $$;

-- Détails à chercher : d'abord les tomes que quelqu'un possède. Une notice vide est revue un mois plus tard.
create function claim_isbns(wanted integer) returns setof text
language sql security definer set search_path = public as $$
  update volume_isbn t set detailed_at = now()
  where t.isbn13 in (
    select i.isbn13 from volume_isbn i
    where i.detailed_at is null or (i.authors is null and i.detailed_at < now() - interval '30 days')
    order by i.detailed_at nulls first, exists (select 1 from copy c where c.volume_id = i.volume_id) desc, i.isbn13 limit least(wanted, 60))
  returning t.isbn13
$$;

create function save_details(items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update volume_isbn t set pages = coalesce(i.pages, t.pages), height_cm = coalesce(i.height, t.height_cm),
    authors = coalesce(i.authors, t.authors), min_age = coalesce(i.age, t.min_age)
  from jsonb_to_recordset(items) as i(isbn text, pages smallint, height smallint, authors text[], age smallint)
  where t.isbn13 = i.isbn;
  get diagnostics changed = row_count;
  return changed;
end $$;

revoke execute on function claim_editions(integer), add_releases(jsonb), claim_isbns(integer), save_details(jsonb) from public, anon, authenticated;
grant execute on function claim_editions(integer), add_releases(jsonb), claim_isbns(integer), save_details(jsonb) to service_role;
