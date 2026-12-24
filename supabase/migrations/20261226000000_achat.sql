-- Lien d'achat par ISBN : choisir le bon quand un tome en a plusieurs.
alter table volume_isbn add column published_year smallint, add column list_price_eur numeric(6,2);

-- Saisi à la main d'abord, puis le tirage le plus récent, puis le moins cher (écarte les coffrets collector).
create view best_isbn with (security_invoker = true) as
select distinct on (i.volume_id) i.volume_id, i.isbn13
from volume_isbn i left join source s on s.id = i.source_id
order by i.volume_id, (s.kind = 'manual') desc nulls last, i.published_year desc nulls last, i.list_price_eur nulls last, i.isbn13;

drop view my_releases;
create view my_releases with (security_invoker = true) as
select m.user_id, m.volume_id, m.edition_id, s.title, e.name as edition_name, v.number, v.label,
  m.qc_date, m.qc_date_status, m.upcoming, b.isbn13
from my_missing m
join volume v on v.id = m.volume_id
join edition e on e.id = m.edition_id
join series s on s.id = e.series_id
left join best_isbn b on b.volume_id = m.volume_id
where m.qc_date is not null
  and (m.upcoming or m.qc_date >= (now() at time zone 'America/Toronto')::date - 90);

revoke all on best_isbn, my_releases from anon, authenticated;
grant select on best_isbn to anon, authenticated;
grant select on my_releases to authenticated;

create or replace function due_alerts()
returns table (user_id uuid, email text, token uuid, items jsonb)
language sql stable security definer set search_path = public as $$
  select a.user_id, u.email::text, a.token,
    jsonb_agg(jsonb_build_object('volume_id', v.id, 'title', s.title, 'number', v.number, 'label', v.label,
      'edition_name', e.name, 'confirmed', m.qc_date_status = 'confirmed', 'isbn13', b.isbn13) order by s.title, v.number)
  from alert_setting a
  join auth.users u on u.id = a.user_id
  join follow f on f.user_id = a.user_id and f.notify
  join my_missing m on m.user_id = a.user_id and m.edition_id = f.edition_id
  join volume v on v.id = m.volume_id
  join edition e on e.id = v.edition_id
  join series s on s.id = e.series_id
  left join best_isbn b on b.volume_id = v.id
  where a.enabled and u.email is not null
    and m.qc_date_status in ('confirmed', 'announced') and not m.upcoming
    and m.qc_date >= greatest((now() at time zone 'America/Toronto')::date - 14, (a.consented_at at time zone 'America/Toronto')::date)
    and not exists (select 1 from alert_sent x where x.user_id = a.user_id and x.volume_id = v.id)
  group by a.user_id, u.email, a.token
$$;
