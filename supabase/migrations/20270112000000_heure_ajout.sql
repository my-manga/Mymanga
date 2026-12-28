-- Le jour d'ajout ne suffit pas aux alertes : le soir, il tombait le lendemain (UTC) et l'alerte restait nouvelle
-- après lecture ; un tome ajouté après la visite du jour ne ressortait pas du tout.
alter table volume_isbn add column added_at timestamptz;
update volume_isbn set added_at = least(added_on::timestamp at time zone 'America/Toronto', now());
alter table volume_isbn alter column added_at set default now(), alter column added_at set not null;

create or replace view my_alerts with (security_invoker = true) as
with day as (select (now() at time zone 'America/Toronto')::date as today),
lacking as (
  select m.volume_id, m.edition_id, m.qc_date, m.qc_date_status, m.upcoming
  from my_missing m join follow f on f.user_id = m.user_id and f.edition_id = m.edition_id
  where m.user_id = auth.uid() and f.notify
), sorted as (
  select l.*, i.added_at, d.dated_at,
    case when l.qc_date_status in ('confirmed', 'announced', 'mine') and not l.upcoming then case when l.qc_date >= day.today - 45 then 'sorti' end
         when l.qc_date_status in ('confirmed', 'announced', 'month') and l.upcoming then 'date'
         when l.qc_date_status in ('unknown', 'estimated') and i.listed_on between day.today - 60 and day.today then 'paru' end as kind
  from lacking l cross join day
  left join lateral (
    select min(listed_on) as listed_on, min(added_at) as added_at from volume_isbn where volume_id = l.volume_id
    -- La réimpression d'un vieux tome n'est pas une nouvelle.
    having coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
  ) i on true
  left join lateral (select min(dated_at) as dated_at from release_date r where r.volume_id = l.volume_id and r.territory = 'QC' and r.released_on = l.qc_date) d on true
), timed as (
  select *, case kind when 'sorti' then greatest(qc_date::timestamp at time zone 'America/Toronto', dated_at)
    when 'date' then dated_at else added_at end as happened_at
  from sorted where kind is not null
)
select t.volume_id, t.edition_id, s.title, e.name as edition_name, v.number, v.label, b.isbn13, t.kind, t.qc_date, t.qc_date_status, t.happened_at,
  t.happened_at > coalesce((select seen_at from alert_seen where user_id = auth.uid()), '-infinity') as fresh
from timed t
join volume v on v.id = t.volume_id
join edition e on e.id = t.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = t.volume_id;
