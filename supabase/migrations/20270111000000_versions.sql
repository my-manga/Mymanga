-- Versions d'un tome : collector, édition limitée, jaquette alternative.
-- Une série entière refaite (Perfect, Couleur) reste une édition. Ici, c'est le même tome présenté autrement :
-- il compte comme le tome, jamais comme un tome de plus.
create table variant (
  id             bigint generated always as identity primary key,
  volume_id      bigint not null references volume on delete cascade,
  name           text not null check (char_length(name) between 2 and 60),
  kind           text not null check (kind in ('collector', 'limitee', 'jaquette', 'autre')),
  isbn13         text check (is_isbn13(isbn13)),  -- vide si elle partage l'ISBN de l'édition standard
  contents       text check (char_length(contents) between 2 and 200),
  published_year smallint,
  list_price_eur numeric(6,2),
  proposed_by    uuid references auth.users on delete cascade,  -- vide : au catalogue; sinon visible par cette personne seulement
  created_at     timestamptz not null default now(),
  unique (id, volume_id),
  unique nulls not distinct (volume_id, name, proposed_by)
);
create unique index variant_isbn on variant (isbn13, proposed_by) nulls not distinct where isbn13 is not null;
create index on variant (proposed_by) where proposed_by is not null;
alter table variant enable row level security;
create policy visible on variant for select using (proposed_by is null or proposed_by = (select auth.uid()));
create policy withdraw on variant for delete to authenticated using (proposed_by = (select auth.uid()));
revoke all on variant from anon, authenticated;
grant select on variant to anon, authenticated;
grant delete on variant to authenticated;

-- Vide : édition standard. La clé double empêche de rattacher la version d'un autre tome.
alter table copy add column variant_id bigint,
  add foreign key (variant_id, volume_id) references variant (id, volume_id) on update cascade on delete set null (variant_id);
create index on copy (variant_id) where variant_id is not null;

-- À part de « wish » : on peut vouloir le collector d'un tome qu'on a déjà.
create table variant_wish (
  user_id    uuid not null references auth.users on delete cascade,
  variant_id bigint not null references variant on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, variant_id)
);
create index on variant_wish (variant_id);
alter table variant_wish enable row level security;
create policy own_rows on variant_wish to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on variant_wish from anon, authenticated;
grant select, insert, update, delete on variant_wish to authenticated;

-- L'ISBN d'un collector ne sert à acheter le tome que s'il n'y en a pas d'autre.
create or replace view best_isbn with (security_invoker = true) as
select distinct on (i.volume_id) i.volume_id, i.isbn13
from volume_isbn i left join source s on s.id = i.source_id
order by i.volume_id, exists (select 1 from variant x where x.isbn13 = i.isbn13 and x.proposed_by is null),
  (s.kind = 'manual') desc nulls last, i.published_year desc nulls last, i.list_price_eur nulls last, i.isbn13;

-- « owned » : cette version précise. « mine » : les versions du tome déjà possédées.
-- « jackets » : les versions qui partagent ce code-barres, à départager par la personne.
drop function find_isbn(text);
create function find_isbn(isbn text)
returns table (volume_id bigint, edition_id bigint, title text, edition_name text, number numeric, label text, owned boolean,
  variant_id bigint, variant_name text, mine text[], jackets jsonb)
language sql stable security invoker set search_path = public as $$
  select v.id, v.edition_id, s.title, e.name, v.number, v.label,
    exists (select 1 from copy c where c.volume_id = v.id and c.user_id = auth.uid() and c.variant_id is not distinct from hit.variant_id),
    hit.variant_id, x.name,
    array(select distinct coalesce(o.name, 'Édition standard') from copy c left join variant o on o.id = c.variant_id
          where c.volume_id = v.id and c.user_id = auth.uid() order by 1),
    case when hit.variant_id is null then (
      select jsonb_agg(jsonb_build_object('id', j.id, 'name', j.name,
        'owned', exists (select 1 from copy c where c.variant_id = j.id and c.user_id = auth.uid())) order by j.name, j.id)
      from variant j where j.volume_id = v.id and j.isbn13 is null) end
  from (
    select y.volume_id as id, y.id as variant_id, case when y.proposed_by is null then 1 else 0 end as rank from variant y where y.isbn13 = isbn
    union all
    select i.volume_id, null, 2 from volume_isbn i where i.isbn13 = isbn
    union all
    select l.volume_id, null, 3 from isbn_link l where l.isbn13 = isbn and l.user_id = auth.uid()
  ) hit
  join volume v on v.id = hit.id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  left join variant x on x.id = hit.variant_id
  order by hit.rank limit 1
$$;

-- Une version absente du catalogue : tout de suite dans la collection de la personne, publique après vérification
-- (update variant set proposed_by = null).
create function propose_variant(volume bigint, name text, kind text, isbn text, contents text, keep_standard boolean) returns bigint
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); new_id bigint; own bigint;
begin
  if me is null then raise exception 'connexion requise'; end if;
  perform 1 from auth.users u where u.id = me for update;  -- deux envois en même temps ne dépassent pas la limite
  if (select count(*) from variant x where x.proposed_by = me and x.created_at > now() - interval '30 days') >= 40
  then raise exception 'limite atteinte' using hint = 'limite'; end if;
  if exists (select 1 from volume_isbn i where i.isbn13 = propose_variant.isbn and i.volume_id <> propose_variant.volume)
    or exists (select 1 from variant x where x.isbn13 = propose_variant.isbn and x.proposed_by is null)
  then raise exception 'isbn déjà pris' using hint = 'isbn'; end if;
  insert into variant (volume_id, name, kind, isbn13, contents, proposed_by)
  values (propose_variant.volume, propose_variant.name, propose_variant.kind,
    -- Le code-barres de l'édition standard ne désigne pas la version : le scan demandera laquelle c'est.
    case when exists (select 1 from best_isbn b where b.volume_id = propose_variant.volume and b.isbn13 = propose_variant.isbn) then null else propose_variant.isbn end,
    propose_variant.contents, me)
  returning id into new_id;
  if not keep_standard then
    select c.id into own from copy c where c.user_id = me and c.volume_id = propose_variant.volume and c.variant_id is null order by c.id limit 1;
  end if;
  if own is null then insert into copy (user_id, volume_id, variant_id) values (me, propose_variant.volume, new_id);
  else update copy set variant_id = new_id where id = own; end if;
  return new_id;
end $$;

-- Une seule définition de la liste d'envies, pour soi et pour le lien partagé.
-- Appelée par la personne, la sécurité par ligne la limite à ses envies.
create function wish_list(who uuid)
returns table (volume_id bigint, edition_id bigint, title text, edition_name text, number numeric, label text, isbn13 text,
  price_cents int, price_from text, created_at timestamptz, variant_id bigint, variant_name text)
language sql stable security invoker set search_path = public as $$
  select v.id, v.edition_id, s.title, e.name, v.number, v.label, coalesce(w.isbn13, b.isbn13),
    case when w.variant_id is null then p.price_cents end, case when w.variant_id is null then p.price_from end,
    w.created_at, w.variant_id, w.name
  from (
    select w.volume_id, null::bigint as variant_id, null::text as name, null::text as isbn13, w.created_at from wish w
    where w.user_id = who and not exists (select 1 from copy c where c.volume_id = w.volume_id and c.user_id = who)
    union all
    select x.volume_id, x.id, x.name, x.isbn13, w.created_at from variant_wish w join variant x on x.id = w.variant_id
    where w.user_id = who and not exists (select 1 from copy c where c.variant_id = x.id and c.user_id = who)
  ) w
  join volume v on v.id = w.volume_id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  left join best_isbn b on b.volume_id = v.id
  left join lateral (
    select f.price_cents, r.name as price_from from offer f join retailer r on r.id = f.retailer_id
    where f.volume_id = v.id and f.price_cents is not null and r.name in ('leslibraires.ca', 'Interforum Canada') and f.checked_at > now() - interval '60 days'
    order by r.name = 'leslibraires.ca' desc limit 1
  ) p on true
$$;

drop view my_wishes;
create view my_wishes with (security_invoker = true) as select * from wish_list(auth.uid());
revoke all on my_wishes from anon, authenticated;
grant select on my_wishes to authenticated;

create or replace function shared_wishes(link uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', h.name, 'wishes', coalesce((
    select jsonb_agg(to_jsonb(w) - 'created_at' order by w.title, w.edition_id, w.number, w.volume_id, w.variant_id nulls first) from wish_list(h.user_id) w
  ), '[]'))
  from wish_share h where h.token = link
$$;

create or replace view my_loans with (security_invoker = true) as
select c.user_id, c.id as copy_id, c.volume_id, s.title, e.name as edition_name, v.number, v.label, c.lent_to, c.lent_on, x.name as variant_name
from copy c
join volume v on v.id = c.volume_id
join edition e on e.id = v.edition_id
join series s on s.id = e.series_id
left join variant x on x.id = c.variant_id
where c.lent_to is not null;

revoke execute on function find_isbn(text), propose_variant(bigint, text, text, text, text, boolean), wish_list(uuid) from public, anon, authenticated;
grant execute on function find_isbn(text), propose_variant(bigint, text, text, text, text, boolean), wish_list(uuid) to authenticated;
