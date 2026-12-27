-- ---------- Alertes dans le site ----------
-- Le robot relit les mêmes dates chaque semaine : seule une date nouvelle ou changée mérite une alerte.
alter table release_date add column dated_at timestamptz not null default now();
update release_date set dated_at = observed_at;
create function keep_dated_at() returns trigger language plpgsql set search_path = public as $$
begin
  new.dated_at := case when new.released_on is distinct from old.released_on or new.precision is distinct from old.precision then now() else old.dated_at end;
  return new;
end $$;
create trigger keep_dated_at before update on release_date for each row execute function keep_dated_at();

create table alert_seen (
  user_id uuid primary key references auth.users on delete cascade,
  seen_at timestamptz not null default now()
);
alter table alert_seen enable row level security;
create policy own_rows on alert_seen to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on alert_seen from anon, authenticated;
grant select, insert, update on alert_seen to authenticated;

-- Une ligne par tome qui me manque dans une série suivie : sorti, daté, ou paru en français sans date d'ici.
create view my_alerts with (security_invoker = true) as
with day as (select (now() at time zone 'America/Toronto')::date as today),
lacking as (
  select m.volume_id, m.edition_id, m.qc_date, m.qc_date_status, m.upcoming
  from my_missing m join follow f on f.user_id = m.user_id and f.edition_id = m.edition_id
  where m.user_id = auth.uid() and f.notify
), sorted as (
  select l.*, i.added_on, d.dated_at,
    case when l.qc_date_status in ('confirmed', 'announced', 'mine') and not l.upcoming then case when l.qc_date >= day.today - 45 then 'sorti' end
         when l.qc_date_status in ('confirmed', 'announced', 'month') and l.upcoming then 'date'
         when l.qc_date_status in ('unknown', 'estimated') and i.listed_on between day.today - 60 and day.today then 'paru' end as kind
  from lacking l cross join day
  left join lateral (
    select min(listed_on) as listed_on, min(added_on) as added_on from volume_isbn where volume_id = l.volume_id
    -- La réimpression d'un vieux tome n'est pas une nouvelle.
    having coalesce(min(published_year), 9999) >= extract(year from min(listed_on)) - 1
  ) i on true
  left join lateral (select min(dated_at) as dated_at from release_date r where r.volume_id = l.volume_id and r.territory = 'QC' and r.released_on = l.qc_date) d on true
), timed as (
  select *, case kind when 'sorti' then greatest(qc_date::timestamp at time zone 'America/Toronto', dated_at)
    when 'date' then dated_at else added_on::timestamp at time zone 'America/Toronto' end as happened_at
  from sorted where kind is not null
)
select t.volume_id, t.edition_id, s.title, e.name as edition_name, v.number, v.label, b.isbn13, t.kind, t.qc_date, t.qc_date_status, t.happened_at,
  t.happened_at > coalesce((select seen_at from alert_seen where user_id = auth.uid()), '-infinity') as fresh
from timed t
join volume v on v.id = t.volume_id
join edition e on e.id = t.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = t.volume_id;
revoke all on my_alerts from anon, authenticated;
grant select on my_alerts to authenticated;

-- ---------- Suggestions ----------
-- Une carte par série, avec son édition la plus complète : le site compare les cartes entre elles.
create view series_card with (security_invoker = true) as
select s.id as series_id, s.title, s.audience, s.genres, o.editions, m.edition_id, m.volumes, f.volume_id, f.isbn13, coalesce(a.authors, '{}') as authors
from series s
join lateral (select array_agg(id) as editions from edition where series_id = s.id) o on o.editions is not null
join lateral (
  select e.id as edition_id, count(v.id)::int as volumes from edition e join volume v on v.edition_id = e.id
  where e.series_id = s.id group by e.id, e.name order by count(v.id) desc, e.name = 'Simple' desc, e.id limit 1
) m on true
left join lateral (
  select v.id as volume_id, b.isbn13 from volume v left join best_isbn b on b.volume_id = v.id
  where v.edition_id = m.edition_id and v.number is not null order by v.number limit 1
) f on true
left join lateral (
  select array_agg(distinct x) as authors from volume v join volume_isbn i on i.volume_id = v.id, unnest(i.authors) x where v.edition_id = m.edition_id
) a on true;
revoke all on series_card from anon, authenticated;
grant select on series_card to anon, authenticated;

create table suggestion_hidden (
  user_id   uuid not null references auth.users on delete cascade,
  series_id bigint not null references series on delete cascade,
  primary key (user_id, series_id)
);
alter table suggestion_hidden enable row level security;
create policy own_rows on suggestion_hidden to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on suggestion_hidden from anon, authenticated;
grant select, insert, delete on suggestion_hidden to authenticated;
