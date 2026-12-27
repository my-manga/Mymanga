-- Prochain tome de chaque série en cours, d'après le rythme de ses derniers tomes. Une estimation, jamais une date.
-- Vérifié le 27 décembre 2026 sur 110 tomes prévisibles, sans Kana ni Glénat : l'arrivée tombe dans le mois prévu,
-- celui d'avant ou celui d'après environ quatre fois sur cinq.
create view expected_next with (security_invoker = true) as
with arrival as (
  -- L'arrivée au Québec si on la connaît, sinon l'entrée à la BnF plus trois semaines, l'écart médian observé.
  select v.edition_id, v.number, coalesce(q.released_on, i.listed_on + 21) as on_day, q.volume_id is not null as known
  from volume v
  left join best_date q on q.volume_id = v.id and q.territory = 'QC' and q.precision = 'day'
  left join (
    select volume_id, min(listed_on) as listed_on from volume_isbn group by 1
    -- La réimpression d'un vieux tome ne dit rien du rythme.
    having coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
  ) i on i.volume_id = v.id
  where v.number = floor(v.number) and coalesce(q.released_on, i.listed_on) is not null
), gap as (
  select *, row_number() over back as rank,
    (on_day - lead(on_day) over back) / (number - lead(number) over back) as days
  from arrival window back as (partition by edition_id order by number desc)
), pace as (
  select edition_id, max(number) as number, max(on_day) filter (where rank = 1) as last_on,
    bool_or(known) filter (where rank = 1) as known, avg(days) as days
  from gap where rank <= 3
  group by 1
  -- Deux ou trois écarts, assez semblables, entre un et douze mois : sinon le rythme ne dit rien.
  having count(days) >= 2 and min(days) > 0 and max(days) - min(days) <= 90 and avg(days) between 30 and 365
)
select p.edition_id, p.number::int + 1 as number, p.last_on + round(p.days)::int as expected_on
from pace p
join edition e on e.id = p.edition_id and e.status = 'ongoing'
join publisher b on b.id = e.publisher_id
-- Ces deux éditeurs déposent leurs tomes par lots : la date d'entrée ne suit pas la parution.
where (p.known or b.name not in ('Kana', 'Glénat'))
  -- Attendu depuis plus d'un mois : la série a changé de rythme.
  and p.last_on + round(p.days)::int >= date_trunc('month', now() at time zone 'America/Toronto')::date - interval '1 month';

create or replace view my_next with (security_invoker = true) as
with recent as (
  select v.edition_id, v.number, min(i.listed_on) as listed_on
  from follow f join volume v on v.edition_id = f.edition_id join volume_isbn i on i.volume_id = v.id
  where f.user_id = auth.uid() and v.number is not null and i.listed_on is not null
  group by 1, 2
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
select f.edition_id, s.title, e.name as edition_name, t.last_volume, floor(t.number)::int + 1 as number, x.expected_on
from follow f
join edition e on e.id = f.edition_id and e.status = 'ongoing'
join series s on s.id = e.series_id
join top t on t.edition_id = f.edition_id
left join expected_next x on x.edition_id = f.edition_id and x.number = floor(t.number)::int + 1
where f.user_id = auth.uid()
  and (select max(r.listed_on) from recent r where r.edition_id = f.edition_id) > (now() at time zone 'America/Toronto')::date - 425
  and not exists (select 1 from volume_qc q where q.edition_id = f.edition_id and q.upcoming);

revoke all on expected_next from anon, authenticated;
grant select on expected_next to anon, authenticated;
