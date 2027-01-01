-- Un tome ajouté à la main peut recevoir son ISBN : sans lui, ni image, ni prix, ni date.
-- Seulement la personne qui a ajouté le tome, et seulement s'il n'a pas encore d'ISBN.
create function can_add_isbn(volume bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from volume_added a where a.volume_id = can_add_isbn.volume and a.user_id = auth.uid())
    and not exists (select 1 from volume_isbn i where i.volume_id = can_add_isbn.volume)
$$;

create function add_volume_isbn(volume bigint, isbn text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from volume v where v.id = add_volume_isbn.volume for update;
  if not can_add_isbn(add_volume_isbn.volume) then raise exception 'ajout refusé' using hint = 'refus'; end if;
  if add_volume_isbn.isbn !~ '^(9782|97910)' then raise exception 'pas un livre en français' using hint = 'langue'; end if;
  if exists (select 1 from volume_isbn i where i.isbn13 = add_volume_isbn.isbn) or exists (select 1 from variant x where x.isbn13 = add_volume_isbn.isbn and x.proposed_by is null)
  then raise exception 'isbn déjà pris' using hint = 'isbn'; end if;
  insert into source (name, kind) values ('Communauté', 'web') on conflict (name) do nothing;
  insert into volume_isbn (isbn13, volume_id, source_id) select add_volume_isbn.isbn, add_volume_isbn.volume, s.id from source s where s.name = 'Communauté';
end $$;

-- L'ISBN refusé annule aussi l'ajout du tome.
drop function add_next_volume(bigint, integer);
create function add_next_volume(edition bigint, expected integer, isbn text default null) returns bigint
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
  if add_next_volume.isbn is not null then perform add_volume_isbn(new_id, add_next_volume.isbn); end if;
  return new_id;
end $$;
revoke execute on function can_add_isbn(bigint), add_volume_isbn(bigint, text), add_next_volume(bigint, integer, text) from public, anon, authenticated;
grant execute on function can_add_isbn(bigint), add_volume_isbn(bigint, text), add_next_volume(bigint, integer, text) to authenticated;

-- La BnF confirme ou corrige un ISBN saisi à la main, et le complète : année, prix, date d'entrée.
create or replace function claim_editions(wanted integer)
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
  join volume v on v.edition_id = e.id and v.number is not null
  left join volume_isbn i on i.volume_id = v.id and i.source_id is distinct from (select x.id from source x where x.name = 'Communauté')
  group by e.id, s.title, p.name
$$;

create or replace function add_releases(items jsonb) returns integer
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
  insert into volume_isbn as t (isbn13, volume_id, source_id, published_year, list_price_eur, listed_on)
  select distinct on (i.isbn) i.isbn, v.id, bnf, i.year, i.price, i.listed
  from jsonb_to_recordset(items) as i(edition bigint, number integer, isbn text, year integer, price numeric, listed date)
  join volume v on v.edition_id = i.edition and v.number = i.number
  on conflict (isbn13) do update set volume_id = excluded.volume_id, source_id = excluded.source_id, published_year = excluded.published_year,
    list_price_eur = excluded.list_price_eur, listed_on = excluded.listed_on
  where t.source_id = (select x.id from source x where x.name = 'Communauté');
  get diagnostics added = row_count;
  return added;
end $$;
