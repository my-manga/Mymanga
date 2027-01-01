-- Un tome commandé, paru ou non, pour ne pas l'acheter deux fois en l'attendant.
create table book_order (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  volume_id  bigint not null references volume,
  variant_id bigint,                                  -- null : l'édition standard, ou une version non précisée
  ordered_on date not null default (now() at time zone 'America/Toronto')::date,
  note       text check (char_length(note) between 1 and 200),  -- où, numéro de commande, délai annoncé
  noted_on   date,                                    -- inscrite par la base, voir date_order_note
  foreign key (variant_id, volume_id) references variant (id, volume_id) on update cascade on delete set null (variant_id)
);
create unique index book_order_once on book_order (user_id, volume_id, coalesce(variant_id, 0)); -- un double clic ne commande pas deux fois
create index on book_order (volume_id);
create index on book_order (variant_id) where variant_id is not null;
alter table book_order enable row level security;
create policy own_rows on book_order to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on book_order from anon, authenticated;
grant select, insert, update, delete on book_order to authenticated;

-- La date suit le texte : relire ou réenregistrer la même note ne la change pas.
create function date_order_note() returns trigger language plpgsql as $$
begin
  if new.note is null then new.noted_on := null;
  elsif tg_op = 'INSERT' or new.note is distinct from old.note then new.noted_on := (now() at time zone 'America/Toronto')::date;
  else new.noted_on := old.noted_on; end if;
  return new;
end $$;
create trigger date_order_note before insert or update on book_order for each row execute function date_order_note();

-- Commander un tome suffit à voir la série dans sa collection.
create trigger follow_on_order after insert on book_order for each row execute function follow_on_copy();

-- Le tome reçu sort des commandes, peu importe comment il entre : fiche, scan, grille ou importation.
create function clear_order() returns trigger language plpgsql as $$
begin
  delete from book_order where user_id = new.user_id and volume_id = new.volume_id and variant_id is not distinct from new.variant_id;
  -- Commandé sans préciser la version, reçu en collector.
  if not found then delete from book_order where user_id = new.user_id and volume_id = new.volume_id and variant_id is null; end if;
  return new;
end $$;
create trigger clear_order after insert or update of variant_id on copy for each row execute function clear_order();

create view my_orders with (security_invoker = true) as
select o.id, o.volume_id, o.variant_id, v.edition_id, s.title, e.name as edition_name, v.number, v.label, x.name as variant_name, o.ordered_on, o.note, o.noted_on,
  q.qc_date, q.qc_date_status, coalesce(q.upcoming, false) as upcoming
from book_order o
join volume v on v.id = o.volume_id
join edition e on e.id = v.edition_id
join series s on s.id = e.series_id
left join variant x on x.id = o.variant_id
left join volume_qc q on q.volume_id = o.volume_id
where o.user_id = auth.uid();
revoke all on my_orders from anon, authenticated;
grant select on my_orders to authenticated;

-- Un tome commandé ne manque plus : ni liste d'achats, ni alerte, ni liste de cadeaux.
create or replace view my_missing with (security_invoker = true) as
select fo.user_id, vq.*
from follow fo
join volume_qc vq on vq.edition_id = fo.edition_id
where not exists (select 1 from copy c where c.user_id = fo.user_id and c.volume_id = vq.volume_id)
  and not exists (select 1 from book_order o where o.user_id = fo.user_id and o.volume_id = vq.volume_id);

create or replace view my_shelf with (security_invoker = true) as
select fo.user_id, e.id as edition_id, s.title, e.name as edition_name, p.name as publisher, e.status,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null), '{}') as numbers,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and o.owned), '{}') as owned,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and not o.owned and vq.upcoming), '{}') as upcoming,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and o.read), '{}') as read,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and not o.owned and o.ordered), '{}') as ordered
from follow fo
join edition e on e.id = fo.edition_id
join series s on s.id = e.series_id
join publisher p on p.id = e.publisher_id
left join volume v on v.edition_id = e.id
left join volume_qc vq on vq.volume_id = v.id
left join lateral (select
  exists (select 1 from copy c where c.user_id = fo.user_id and c.volume_id = v.id) as owned,
  exists (select 1 from reading r where r.user_id = fo.user_id and r.volume_id = v.id) as read,
  exists (select 1 from book_order b where b.user_id = fo.user_id and b.volume_id = v.id) as ordered) o on true
group by fo.user_id, e.id, s.title, e.name, p.name, e.status;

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
      and not exists (select 1 from book_order o where o.volume_id = w.volume_id and o.user_id = who)
    union all
    select x.volume_id, x.id, x.name, x.isbn13, w.created_at,
      case when x.qc_checked_at > now() - interval '60 days' then x.qc_price_cents end, x.qc_from from variant_wish w join variant x on x.id = w.variant_id
    where w.user_id = who and not exists (select 1 from copy c where c.variant_id = x.id and c.user_id = who)
      and not exists (select 1 from book_order o where o.variant_id = x.id and o.user_id = who)
  ) w
  join volume v on v.id = w.volume_id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  left join best_isbn b on b.volume_id = v.id
  left join best_price p on p.volume_id = v.id
$$;

drop function find_isbn(text);
create function find_isbn(isbn text)
returns table (volume_id bigint, edition_id bigint, title text, edition_name text, number numeric, label text, owned boolean,
  variant_id bigint, variant_name text, mine text[], jackets jsonb, orders jsonb)
language sql stable security invoker set search_path = public as $$
  select v.id, v.edition_id, s.title, e.name, v.number, v.label,
    exists (select 1 from copy c where c.volume_id = v.id and c.user_id = auth.uid() and c.variant_id is not distinct from hit.variant_id),
    hit.variant_id, x.name,
    array(select distinct coalesce(o.name, 'Édition standard') from copy c left join variant o on o.id = c.variant_id
          where c.volume_id = v.id and c.user_id = auth.uid() order by 1),
    case when hit.variant_id is null then (
      select jsonb_agg(jsonb_build_object('id', j.id, 'name', j.name,
        'owned', exists (select 1 from copy c where c.variant_id = j.id and c.user_id = auth.uid())) order by j.name, j.id)
      from variant j where j.volume_id = v.id and j.isbn13 is null) end,
    (select jsonb_agg(jsonb_build_object('name', o.variant_name, 'ordered_on', o.ordered_on, 'note', o.note, 'noted_on', o.noted_on) order by o.ordered_on, o.id) from my_orders o where o.volume_id = v.id)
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
revoke execute on function find_isbn(text) from public, anon, authenticated;
grant execute on function find_isbn(text) to authenticated;
