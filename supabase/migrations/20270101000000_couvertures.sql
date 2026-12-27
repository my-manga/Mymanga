-- Deuxième source de couvertures : le numéro de l'image chez Open Library, seulement pour les tomes sans image à la BnF.
alter table volume_isbn add column cover_id bigint, add column cover_tried_at timestamptz;

-- D'abord les tomes que quelqu'un possède. Un tome resté sans image est revu deux mois plus tard.
create function claim_covers(wanted integer) returns setof text
language sql security definer set search_path = public as $$
  update volume_isbn t set cover_tried_at = now()
  where t.isbn13 in (
    select i.isbn13 from volume_isbn i
    where i.cover_id is null and (i.cover_tried_at is null or i.cover_tried_at < now() - interval '60 days')
    order by i.cover_tried_at nulls first, exists (select 1 from copy c where c.volume_id = i.volume_id) desc, i.isbn13 limit least(wanted, 60))
  returning t.isbn13
$$;

-- Sans numéro, c'est que la source n'a pas répondu : on réessaie le lendemain.
create function save_covers(items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare found integer;
begin
  update volume_isbn t set cover_id = i.cover, cover_tried_at = case when i.cover is null then now() - interval '59 days' else now() end
  from jsonb_to_recordset(items) as i(isbn text, cover bigint) where t.isbn13 = i.isbn;
  select count(*) into found from jsonb_to_recordset(items) as i(cover bigint) where i.cover is not null;
  return found;
end $$;

revoke execute on function claim_covers(integer), save_covers(jsonb) from public, anon, authenticated;
grant execute on function claim_covers(integer), save_covers(jsonb) to service_role;
