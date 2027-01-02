-- Consultations, sur douze mois, de l'article de Wikipédia en français de chaque série (Wikimedia, données CC0).
-- Une série sans article propre n'a pas de ligne, donc pas de rang.
create table series_popularity (
  series_id bigint primary key references series on delete cascade,
  article   text not null unique,                       -- un article ne classe qu'une série
  views     integer not null check (views >= 0),
  until     date not null                               -- dernier jour compté
);
alter table series_popularity enable row level security;
create policy public_read on series_popularity for select to anon, authenticated using (true);
revoke all on series_popularity from anon, authenticated;
grant select on series_popularity to anon, authenticated;

-- Les articles dont le dernier mois complet n'est pas encore compté.
create function due_popularity(most integer) returns table (series_id bigint, article text)
language sql stable security definer set search_path = public as $$
  select p.series_id, p.article from series_popularity p
  where p.until < date_trunc('month', now() at time zone 'utc')::date - 1
  order by p.until, p.views desc limit least(most, 10)
$$;
create function save_popularity(items jsonb) returns void
language sql security definer set search_path = public as $$
  update series_popularity p set views = i.views, until = date_trunc('month', now() at time zone 'utc')::date - 1
  from jsonb_to_recordset(items) as i(series_id bigint, views integer) where p.series_id = i.series_id
$$;
revoke all on function due_popularity(integer), save_popularity(jsonb) from public, anon, authenticated;
grant execute on function due_popularity(integer), save_popularity(jsonb) to service_role;
