-- « Tout lu » ne note pas de date : une série peut être commencée sans qu'on sache quand.
create or replace view my_reading with (security_invoker = true) as
with unread as (
  select distinct c.user_id, c.volume_id, v.edition_id, v.number, v.label
  from copy c join volume v on v.id = c.volume_id
  where not exists (select 1 from reading r where r.user_id = c.user_id and r.volume_id = c.volume_id)
)
select distinct on (u.user_id, u.edition_id) u.user_id, u.edition_id, s.title, e.name as edition_name,
  u.volume_id, u.number, u.label, count(*) over (partition by u.user_id, u.edition_id)::int as unread,
  (select max(r.read_on) from reading r join volume v on v.id = r.volume_id where r.user_id = u.user_id and v.edition_id = u.edition_id) as last_read,
  exists (select 1 from reading r join volume v on v.id = r.volume_id where r.user_id = u.user_id and v.edition_id = u.edition_id) as started
from unread u
join edition e on e.id = u.edition_id
join series s on s.id = e.series_id
order by u.user_id, u.edition_id, u.number nulls last, u.volume_id;
