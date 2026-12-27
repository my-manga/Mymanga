-- Nouveautés sans rien de personnel : la seule vue ouverte aux visiteurs. Les tables privées leur restent fermées.
create view new_releases with (security_invoker = true) as
with listed as (
  -- La réimpression d'un vieux tome n'est pas une nouveauté.
  select volume_id, min(listed_on) as listed_on from volume_isbn group by 1
  having min(listed_on) is not null and coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
)
select v.id as volume_id, v.edition_id, s.title, e.name as edition_name, v.number, v.label, d.seen_on, d.local_date
from volume v
join edition e on e.id = v.edition_id
join series s on s.id = e.series_id
join volume_qc q on q.volume_id = v.id
left join listed l on l.volume_id = v.id
cross join lateral (select q.qc_date_status in ('confirmed', 'announced', 'month', 'mine') as local_date) k
cross join lateral (select k.local_date, case when k.local_date then q.qc_date else l.listed_on end as seen_on) d
where not q.upcoming
  and d.seen_on between (now() at time zone 'America/Toronto')::date - 183 and (now() at time zone 'America/Toronto')::date;

create or replace view new_volumes with (security_invoker = true) as
select r.*,
  exists (select 1 from copy c where c.volume_id = r.volume_id and c.user_id = auth.uid()) as owned,
  exists (select 1 from follow f where f.edition_id = r.edition_id and f.user_id = auth.uid()) as followed
from new_releases r;

revoke all on new_releases from anon, authenticated;
grant select on new_releases to anon, authenticated;

-- Déjà lus : ce qu'on importe, une série, ou toute la collection (sans argument). La date de lecture reste inconnue.
create function mark_read(items jsonb default null) returns integer
language sql security invoker set search_path = public as $$
  with added as (
    insert into reading (user_id, volume_id, read_on)
    select distinct auth.uid(), c.volume_id, null::date
    from copy c join volume v on v.id = c.volume_id
    where c.user_id = auth.uid() and (items is null or exists (
      select 1 from jsonb_to_recordset(items) as i(edition bigint, "from" numeric, "to" numeric)
      where i.edition = v.edition_id and (i."from" is null or v.number between i."from" and i."to")))
    on conflict (user_id, volume_id) do nothing
    returning 1
  ) select count(*)::int from added
$$;
revoke execute on function mark_read(jsonb) from public, anon, authenticated;
grant execute on function mark_read(jsonb) to authenticated;

-- Vrais noms des éditions, au lieu de l'année et du format.
update edition e set name = x.new_name
from (values ('dragon-ball', 'de 2024, 21 cm', 'Full Color, l''enfance de Goku'), ('soul-eater', 'de 2023, 21 cm', 'Perfect Edition')) as x(slug, old_name, new_name)
join series s on s.slug = x.slug
where e.series_id = s.id and e.name = x.old_name;
