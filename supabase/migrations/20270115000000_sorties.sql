-- Les sorties d'ici, du mois en cours et après, pour tout le monde.
-- Seulement des dates relevées : ni les estimations, ni les dates notées par une seule personne.
create view qc_releases with (security_invoker = true) as
with dated as (
  select d.volume_id, null::bigint as variant_id, null::text as variant_name, b.isbn13, d.released_on, d.precision, s.name as date_from, p.price_cents, p.price_from
  from best_date d
  join source s on s.id = d.source_id
  left join best_isbn b on b.volume_id = d.volume_id
  left join best_price p on p.volume_id = d.volume_id
  where d.territory = 'QC'
  union all
  select x.volume_id, x.id, x.name, x.isbn13, x.qc_date, x.qc_precision, x.qc_from,
    case when x.qc_checked_at > now() - interval '60 days' then x.qc_price_cents end, x.qc_from
  from variant x
  where x.proposed_by is null and x.qc_date is not null
)
select d.volume_id, d.variant_id, v.edition_id, s.title, e.name as edition_name, v.number, v.label, d.variant_name, d.isbn13,
  d.released_on, d.precision, d.date_from, d.price_cents, d.price_from
from dated d
join volume v on v.id = d.volume_id
join edition e on e.id = v.edition_id
join series s on s.id = e.series_id
where d.released_on >= date_trunc('month', now() at time zone 'America/Toronto')::date;
revoke all on qc_releases from anon, authenticated;
grant select on qc_releases to anon, authenticated;
