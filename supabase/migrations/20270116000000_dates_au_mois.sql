-- Un tome dont on ne connaît que le mois est tenu pour sorti une fois ce mois fini. L'avis le dit, sans inventer de jour.
create or replace view user_alerts with (security_invoker = true) as
with day as (select (now() at time zone 'America/Toronto')::date as today),
lacking as (
  select m.user_id, m.volume_id, m.edition_id, m.qc_date, m.qc_date_status, m.upcoming,
    case when m.qc_date_status = 'month' then (m.qc_date + interval '1 month')::date else m.qc_date end as out_on
  from my_missing m join follow f on f.user_id = m.user_id and f.edition_id = m.edition_id
  where f.notify
), sorted as (
  select l.*, i.added_at, d.dated_at, p.told_at,
    case when l.qc_date_status in ('confirmed', 'announced', 'month', 'mine') and not l.upcoming then case when l.out_on >= day.today - 45 then 'sorti' end
         when l.qc_date_status in ('confirmed', 'announced', 'month') and l.upcoming then 'date'
         when l.qc_date_status in ('unknown', 'estimated') and i.listed_on between day.today - 60 and day.today then 'paru' end as kind
  from lacking l cross join day
  left join lateral (
    select min(listed_on) as listed_on, min(added_at) as added_at from volume_isbn where volume_id = l.volume_id
    -- La réimpression d'un vieux tome n'est pas une nouvelle.
    having coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
  ) i on true
  left join lateral (select min(dated_at) as dated_at from release_date r where r.volume_id = l.volume_id and r.territory = 'QC' and r.released_on = l.qc_date) d on true
  -- Une librairie précise ensuite le jour : la sortie du même mois a déjà été annoncée.
  left join lateral (
    select min(greatest((r.released_on + interval '1 month') at time zone 'America/Toronto', r.dated_at)) as told_at from release_date r
    where r.volume_id = l.volume_id and r.territory = 'QC' and r.precision = 'month' and r.released_on = date_trunc('month', l.qc_date)::date
      and (r.released_on + interval '1 month')::date <= day.today
  ) p on true
), timed as (
  select *, case kind when 'sorti' then least(greatest(out_on::timestamp at time zone 'America/Toronto', dated_at), told_at)
    when 'date' then dated_at else added_at end as happened_at
  from sorted where kind is not null
)
select t.volume_id, t.edition_id, s.title, e.name as edition_name, v.number, v.label, b.isbn13, t.kind, t.qc_date, t.qc_date_status, t.happened_at,
  t.happened_at > coalesce((select seen_at from alert_seen x where x.user_id = t.user_id), '-infinity') as fresh, t.user_id
from timed t
join volume v on v.id = t.volume_id
join edition e on e.id = t.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = t.volume_id;

create or replace function due_alerts()
returns table (user_id uuid, email text, token uuid, items jsonb)
language sql stable security definer set search_path = public as $$
  select a.user_id, u.email::text, a.token,
    jsonb_agg(jsonb_build_object('volume_id', v.id, 'title', s.title, 'number', v.number, 'label', v.label,
      'edition_name', e.name, 'confirmed', m.qc_date_status = 'confirmed', 'month', case when m.qc_date_status = 'month' then m.qc_date end,
      'isbn13', b.isbn13) order by s.title, v.number)
  from alert_setting a
  join auth.users u on u.id = a.user_id
  join follow f on f.user_id = a.user_id and f.notify
  join my_missing m on m.user_id = a.user_id and m.edition_id = f.edition_id
  cross join lateral (select case when m.qc_date_status = 'month' then (m.qc_date + interval '1 month')::date else m.qc_date end as out_on,
    case when m.qc_date_status = 'month' then 31 else 14 end as days) o
  join volume v on v.id = m.volume_id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  left join best_isbn b on b.volume_id = v.id
  where a.enabled and u.email is not null
    and m.qc_date_status in ('confirmed', 'announced', 'month') and not m.upcoming
    and o.out_on >= greatest((now() at time zone 'America/Toronto')::date - o.days, (a.consented_at at time zone 'America/Toronto')::date)
    and not exists (select 1 from alert_sent x where x.user_id = a.user_id and x.volume_id = v.id)
  group by a.user_id, u.email, a.token
$$;

-- Nouveautés : dire si la date est au jour, au mois ou à confirmer.
create or replace view new_releases with (security_invoker = true) as
with listed as (
  -- La réimpression d'un vieux tome n'est pas une nouveauté.
  select volume_id, min(listed_on) as listed_on from volume_isbn group by 1
  having min(listed_on) is not null and coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
)
select v.id as volume_id, v.edition_id, s.title, e.name as edition_name, v.number, v.label, d.seen_on, d.local_date, q.qc_date_status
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
select r.volume_id, r.edition_id, r.title, r.edition_name, r.number, r.label, r.seen_on, r.local_date,
  exists (select 1 from copy c where c.volume_id = r.volume_id and c.user_id = auth.uid()) as owned,
  exists (select 1 from follow f where f.edition_id = r.edition_id and f.user_id = auth.uid()) as followed, r.qc_date_status
from new_releases r;
