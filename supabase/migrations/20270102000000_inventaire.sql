-- Inventaire remplace Open Library : mêmes tomes et davantage, plus rapide, et l'image passe par notre serveur.
-- Le numéro Open Library (cover_id) n'est plus rempli ni lu.
alter table volume_isbn add column cover_hash text check (cover_hash ~ '^[0-9a-f]{40}$');
update volume_isbn set cover_tried_at = null;

create or replace function claim_covers(wanted integer) returns setof text
language sql security definer set search_path = public as $$
  update volume_isbn t set cover_tried_at = now()
  where t.isbn13 in (
    select i.isbn13 from volume_isbn i
    where i.cover_hash is null and (i.cover_tried_at is null or i.cover_tried_at < now() - interval '60 days')
    order by i.cover_tried_at nulls first, exists (select 1 from copy c where c.volume_id = i.volume_id) desc, i.isbn13 limit least(wanted, 60))
  returning t.isbn13
$$;

create or replace function save_covers(items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare found integer;
begin
  update volume_isbn t set cover_hash = i.cover, cover_tried_at = case when i.cover is null then now() - interval '59 days' else now() end
  from jsonb_to_recordset(items) as i(isbn text, cover text) where t.isbn13 = i.isbn;
  select count(*) into found from jsonb_to_recordset(items) as i(cover text) where i.cover is not null;
  return found;
end $$;
