-- Scan : reconnaître un ISBN, compter les inconnus et laisser chacun associer les siens.
-- L'association reste privée : elle ne change pas le catalogue des autres sans validation.

create table isbn_link (
  user_id    uuid not null references auth.users on delete cascade,
  isbn13     text not null check (is_isbn13(isbn13)),
  volume_id  bigint not null references volume on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, isbn13)
);
alter table isbn_link enable row level security;
create policy own_rows on isbn_link to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on isbn_link from anon, authenticated;
grant select, insert, update, delete on isbn_link to authenticated;

-- Le catalogue l'emporte sur l'association personnelle.
create function find_isbn(isbn text)
returns table (volume_id bigint, edition_id bigint, title text, edition_name text, number numeric, label text, owned boolean)
language sql stable security invoker set search_path = public as $$
  select v.id, v.edition_id, s.title, e.name, v.number, v.label,
    exists (select 1 from copy c where c.volume_id = v.id and c.user_id = auth.uid())
  from (
    select id, 0 as rank from volume where isbn13 = isbn
    union all
    select l.volume_id, 1 from isbn_link l where l.isbn13 = isbn and l.user_id = auth.uid()
  ) hit
  join volume v on v.id = hit.id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  order by hit.rank limit 1
$$;

-- isbn_miss reste fermée aux utilisateurs : cette fonction ne fait qu'incrémenter le compteur.
create function report_isbn_miss(isbn text) returns void
language sql security definer set search_path = public as $$
  insert into isbn_miss (isbn13) values (isbn)
  on conflict (isbn13) do update set hits = isbn_miss.hits + 1, last_seen = now()
$$;
revoke execute on function find_isbn(text), report_isbn_miss(text) from public, anon;
grant execute on function find_isbn(text), report_isbn_miss(text) to authenticated;
