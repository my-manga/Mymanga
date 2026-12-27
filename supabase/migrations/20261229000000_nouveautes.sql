-- Jour où la BnF a enregistré le tome : le meilleur repère public et réutilisable d'une nouveauté.
alter table volume_isbn add column listed_on date;

-- Tomes arrivés depuis six mois, tout le catalogue. Une date d'ici connue passe avant celle de la BnF.
create view new_volumes with (security_invoker = true) as
with listed as (
  -- La réimpression d'un vieux tome n'est pas une nouveauté.
  select volume_id, min(listed_on) as listed_on from volume_isbn group by 1
  having min(listed_on) is not null and coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
)
select v.id as volume_id, v.edition_id, s.title, e.name as edition_name, v.number, v.label, d.seen_on, d.local_date,
  exists (select 1 from copy c where c.volume_id = v.id and c.user_id = auth.uid()) as owned,
  exists (select 1 from follow f where f.edition_id = v.edition_id and f.user_id = auth.uid()) as followed
from volume v
join edition e on e.id = v.edition_id
join series s on s.id = e.series_id
join volume_qc q on q.volume_id = v.id
left join listed l on l.volume_id = v.id
cross join lateral (select q.qc_date_status in ('confirmed', 'announced', 'month', 'mine') as local_date) k
cross join lateral (select k.local_date, case when k.local_date then q.qc_date else l.listed_on end as seen_on) d
where not q.upcoming
  and d.seen_on between (now() at time zone 'America/Toronto')::date - 183 and (now() at time zone 'America/Toronto')::date;

-- Dates à venir connues, toutes séries : la mienne, une date partagée ou une estimation.
create view coming_volumes with (security_invoker = true) as
select q.volume_id, q.edition_id, s.title, e.name as edition_name, v.number, v.label, q.qc_date, q.qc_date_status, b.isbn13,
  exists (select 1 from copy c where c.volume_id = v.id and c.user_id = auth.uid()) as owned,
  exists (select 1 from follow f where f.edition_id = q.edition_id and f.user_id = auth.uid()) as followed
from volume_qc q
join volume v on v.id = q.volume_id
join edition e on e.id = q.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = q.volume_id
where q.upcoming;

-- Tome qui suit le dernier connu, pour mes séries encore actives : aucune parution depuis 14 mois, on n'annonce rien.
create view my_next with (security_invoker = true) as
with recent as (
  select v.edition_id, v.number, min(i.listed_on) as listed_on
  from follow f join volume v on v.edition_id = f.edition_id join volume_isbn i on i.volume_id = v.id
  where f.user_id = auth.uid() and v.number is not null and i.listed_on is not null
  group by 1, 2
), pace as (
  select edition_id, max(listed_on) as last_on,
    case when max(number) - min(number) >= 2 then (max(listed_on) - min(listed_on)) / (max(number) - min(number)) end as days
  from recent group by 1
), top as (
  select distinct on (v.edition_id) v.edition_id, v.id as last_volume, v.number
  from follow f join volume v on v.edition_id = f.edition_id
  where f.user_id = auth.uid() and v.number is not null
    -- Un tome ajouté par quelqu'un d'autre, sans ISBN ni date visible pour moi, n'est pas encore paru.
    and (exists (select 1 from volume_isbn i where i.volume_id = v.id)
      or exists (select 1 from copy c where c.volume_id = v.id and c.user_id = auth.uid())
      or exists (select 1 from volume_qc q where q.volume_id = v.id and q.qc_date_status <> 'unknown'))
  order by v.edition_id, v.number desc
)
select f.edition_id, s.title, e.name as edition_name, t.last_volume, floor(t.number)::int + 1 as number,
  -- Entre un et douze mois par tome; au-delà, le rythme ne dit rien.
  case when r.number = t.number and p.days between 30 and 365 then (p.last_on + round(p.days)::int) end as expected_on
from follow f
join edition e on e.id = f.edition_id and e.status = 'ongoing'
join series s on s.id = e.series_id
join top t on t.edition_id = f.edition_id
join pace p on p.edition_id = f.edition_id
join recent r on r.edition_id = f.edition_id and r.listed_on = p.last_on
where f.user_id = auth.uid()
  and p.last_on > (now() at time zone 'America/Toronto')::date - 425
  and not exists (select 1 from volume_qc q where q.edition_id = f.edition_id and q.upcoming);

revoke all on new_volumes, coming_volumes, my_next from anon, authenticated;
grant select on new_volumes, coming_volumes, my_next to authenticated;
