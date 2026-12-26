-- Lecture, prêts et liste d'achats.
alter table copy
  add column lent_to text check (char_length(lent_to) between 1 and 60),
  add column lent_on date,
  add constraint lent_both check ((lent_to is null) = (lent_on is null));
create index on reading (volume_id);

create or replace view my_shelf with (security_invoker = true) as
select fo.user_id, e.id as edition_id, s.title, e.name as edition_name, p.name as publisher, e.status,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null), '{}') as numbers,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and o.owned), '{}') as owned,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and not o.owned and vq.upcoming), '{}') as upcoming,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and o.read), '{}') as read
from follow fo
join edition e on e.id = fo.edition_id
join series s on s.id = e.series_id
join publisher p on p.id = e.publisher_id
left join volume v on v.edition_id = e.id
left join volume_qc vq on vq.volume_id = v.id
left join lateral (select
  exists (select 1 from copy c where c.user_id = fo.user_id and c.volume_id = v.id) as owned,
  exists (select 1 from reading r where r.user_id = fo.user_id and r.volume_id = v.id) as read) o on true
group by fo.user_id, e.id, s.title, e.name, p.name, e.status;

-- Prochain tome à lire par édition : le premier possédé et non lu.
create view my_reading with (security_invoker = true) as
with unread as (
  select distinct c.user_id, c.volume_id, v.edition_id, v.number, v.label
  from copy c join volume v on v.id = c.volume_id
  where not exists (select 1 from reading r where r.user_id = c.user_id and r.volume_id = c.volume_id)
)
select distinct on (u.user_id, u.edition_id) u.user_id, u.edition_id, s.title, e.name as edition_name,
  u.volume_id, u.number, u.label, count(*) over (partition by u.user_id, u.edition_id)::int as unread,
  (select max(r.read_on) from reading r join volume v on v.id = r.volume_id where r.user_id = u.user_id and v.edition_id = u.edition_id) as last_read
from unread u
join edition e on e.id = u.edition_id
join series s on s.id = e.series_id
order by u.user_id, u.edition_id, u.number nulls last, u.volume_id;

-- Prochain tome à acheter par édition suivie : le premier trou déjà paru.
create view my_wants with (security_invoker = true) as
select distinct on (m.user_id, m.edition_id) m.user_id, m.edition_id, s.title, e.name as edition_name,
  m.volume_id, v.number, v.label, b.isbn13, count(*) over (partition by m.user_id, m.edition_id)::int as missing,
  exists (select 1 from copy c join volume o on o.id = c.volume_id where c.user_id = m.user_id and o.edition_id = m.edition_id) as started
from my_missing m
join volume v on v.id = m.volume_id
join edition e on e.id = m.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = m.volume_id
where not coalesce(m.upcoming, false)
order by m.user_id, m.edition_id, v.number nulls last, v.id;

create view my_loans with (security_invoker = true) as
select c.user_id, c.id as copy_id, c.volume_id, s.title, e.name as edition_name, v.number, v.label, c.lent_to, c.lent_on
from copy c
join volume v on v.id = c.volume_id
join edition e on e.id = v.edition_id
join series s on s.id = e.series_id
where c.lent_to is not null;

revoke all on my_reading, my_wants, my_loans from anon, authenticated;
grant select on my_reading, my_wants, my_loans to authenticated;
