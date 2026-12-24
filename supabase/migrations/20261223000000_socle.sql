-- MyManga : modèle de données du MVP (Postgres 15+, pensé pour Supabase)
-- série -> édition -> tome (ISBN) -> dates par territoire + offres en librairie
-- Le catalogue est public en lecture. Les données de collection sont privées (RLS).

create function is_isbn13(v text) returns boolean language sql immutable as $$
  select v ~ '^97[89][0-9]{10}$' and (
    select sum(substr(v, i, 1)::int * case when i % 2 = 1 then 1 else 3 end) % 10 = 0
    from generate_series(1, 13) i)
$$;

-- ---------- Catalogue ----------
create table publisher (
  id      bigint generated always as identity primary key,
  name    text not null unique,
  aliases text[] not null default '{}'            -- ex. Kazé -> Crunchyroll
);

create table series (
  id      bigint generated always as identity primary key,
  title   text not null,
  slug    text not null unique,
  search_key text not null,                       -- titre et alias sans accents, en minuscules
  aliases text[] not null default '{}'
);

create table edition (                            -- simple, Perfect, Hokage...
  id            bigint generated always as identity primary key,
  series_id     bigint not null references series,
  publisher_id  bigint not null references publisher,
  name          text not null default 'Simple',
  language      text not null default 'fr',
  status        text not null default 'ongoing'
                check (status in ('ongoing', 'finished', 'paused', 'cancelled')),
  unique (series_id, publisher_id, name, language)
);

create table volume (
  id          bigint generated always as identity primary key,
  edition_id  bigint not null references edition,
  number      numeric(6,1),                       -- 0 et 10.5 permis, null = hors-série
  label       text,
  isbn13      text unique check (is_isbn13(isbn13)),
  cover_url   text,
  unique (edition_id, number),
  check (number is not null or label is not null)
);

create table source (                             -- d'où vient chaque donnée
  id    bigint generated always as identity primary key,
  name  text not null unique,
  kind  text not null check (kind in ('manual', 'partner', 'feed', 'web'))
);

create table release_date (
  volume_id    bigint not null references volume on delete cascade,
  territory    text not null check (territory in ('FR', 'QC')),
  source_id    bigint not null references source,
  released_on  date not null,                     -- 1er du mois si precision = month
  precision    text not null default 'day' check (precision in ('day', 'month')),
  confirmed    boolean not null default false,
  observed_at  timestamptz not null default now(),
  primary key (volume_id, territory, source_id),
  check (precision = 'day' or extract(day from released_on) = 1)
);

create table retailer (
  id    bigint generated always as identity primary key,
  name  text not null unique,
  url   text not null
);

create table offer (
  volume_id    bigint not null references volume on delete cascade,
  retailer_id  bigint not null references retailer,
  price_cents  int check (price_cents > 0),       -- $ CA avant taxes, null = non affiché
  url          text not null,
  availability text not null default 'unknown'
               check (availability in ('in_stock', 'preorder', 'out_of_stock', 'unknown')),
  checked_at   timestamptz not null default now(),
  primary key (volume_id, retailer_id)
);

-- ---------- Collection (privée) ----------
create table follow (                             -- éditions suivies
  user_id     uuid not null references auth.users on delete cascade,
  edition_id  bigint not null references edition,
  notify      boolean not null default true,
  primary key (user_id, edition_id)
);

create table copy (                               -- une ligne par exemplaire : doublons permis
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users on delete cascade,
  volume_id   bigint not null references volume,
  paid_cents  int check (paid_cents >= 0),
  acquired_on date,
  note        text,
  created_at  timestamptz not null default now()
);
create index on copy (user_id, volume_id);

-- Posséder un tome suffit à voir la série dans sa collection.
create function follow_on_copy() returns trigger language plpgsql as $$
begin
  insert into follow (user_id, edition_id)
  select new.user_id, v.edition_id from volume v where v.id = new.volume_id
  on conflict do nothing;
  return new;
end $$;
create trigger follow_on_copy after insert on copy for each row execute function follow_on_copy();

create table reading (
  user_id    uuid not null references auth.users on delete cascade,
  volume_id  bigint not null references volume,
  read_on    date,
  primary key (user_id, volume_id)
);

create table wish (
  user_id    uuid not null references auth.users on delete cascade,
  volume_id  bigint not null references volume,
  primary key (user_id, volume_id)
);

create table isbn_miss (                          -- scans inconnus : quoi ajouter en premier
  isbn13     text primary key check (is_isbn13(isbn13)),
  hits       int not null default 1,
  last_seen  timestamptz not null default now()
);

-- ---------- Vues ----------
-- Meilleure date connue : confirmée, puis précise au jour, puis la plus récente.
create view best_date with (security_invoker = true) as
select distinct on (volume_id, territory) *
from release_date
order by volume_id, territory, confirmed desc, (precision = 'day') desc, observed_at desc, source_id;

-- Écart France -> Québec par tome. Une date au mois près est exclue : elle fausserait la médiane.
create view qc_lag with (security_invoker = true) as
select f.volume_id, e.publisher_id, q.released_on - f.released_on as days
from best_date f
join best_date q on q.volume_id = f.volume_id and q.territory = 'QC'
join volume v on v.id = f.volume_id
join edition e on e.id = v.edition_id
where f.territory = 'FR' and f.precision = 'day' and q.precision = 'day';

-- Date au Québec, ou estimation clairement identifiée comme telle.
-- Médiane de l'éditeur à partir de 5 tomes, sinon médiane globale.
-- « upcoming » se calcule à l'heure du Québec; un mois est à venir jusqu'à sa fin.
create view volume_qc with (security_invoker = true) as
with by_pub as (
  select publisher_id, percentile_cont(0.5) within group (order by days) as d
  from qc_lag group by 1 having count(*) >= 5
), overall as (
  select percentile_cont(0.5) within group (order by days) as d from qc_lag
), dated as (
select v.id as volume_id, v.edition_id,
  coalesce(q.released_on, f.released_on + round(coalesce(p.d, o.d))::int) as qc_date,
  case when q.volume_id is not null then
         case when q.precision = 'month' then 'month'
              when q.confirmed then 'confirmed' else 'announced' end
       when f.volume_id is not null and coalesce(p.d, o.d) is not null then 'estimated'
       else 'unknown' end as qc_date_status
from volume v
join edition e on e.id = v.edition_id
cross join overall o
left join by_pub p on p.publisher_id = e.publisher_id
left join best_date q on q.volume_id = v.id and q.territory = 'QC'
left join best_date f on f.volume_id = v.id and f.territory = 'FR'
)
select *,
  coalesce(case when qc_date_status = 'month' then (qc_date + interval '1 month')::date else qc_date end
           > (now() at time zone 'America/Toronto')::date, false) as upcoming
from dated;

-- Tomes non possédés des éditions suivies, à venir ou déjà sortis.
create view my_missing with (security_invoker = true) as
select fo.user_id, vq.*
from follow fo
join volume_qc vq on vq.edition_id = fo.edition_id
where not exists (select 1 from copy c where c.user_id = fo.user_id and c.volume_id = vq.volume_id);

-- Une ligne par édition suivie : évite de lire des milliers de tomes pour afficher la collection.
create view my_shelf with (security_invoker = true) as
select fo.user_id, e.id as edition_id, s.title, e.name as edition_name, p.name as publisher, e.status,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null), '{}') as numbers,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and o.owned), '{}') as owned,
  coalesce(array_agg(v.number order by v.number) filter (where v.number is not null and not o.owned and vq.upcoming), '{}') as upcoming
from follow fo
join edition e on e.id = fo.edition_id
join series s on s.id = e.series_id
join publisher p on p.id = e.publisher_id
left join volume v on v.edition_id = e.id
left join volume_qc vq on vq.volume_id = v.id
left join lateral (select exists (
  select 1 from copy c where c.user_id = fo.user_id and c.volume_id = v.id) as owned) o on true
group by fo.user_id, e.id, s.title, e.name, p.name, e.status;

-- ---------- Droits ----------
do $$
declare t text;
begin
  foreach t in array array['publisher','series','edition','volume','source','release_date','retailer','offer'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy public_read on %I for select using (true)', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to anon, authenticated', t);
  end loop;
  foreach t in array array['follow','copy','reading','wish'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
alter table isbn_miss enable row level security;  -- écrit par le serveur seulement
revoke all on isbn_miss from anon, authenticated;
revoke all on best_date, qc_lag, volume_qc, my_missing, my_shelf from anon, authenticated;
grant select on best_date, qc_lag, volume_qc to anon, authenticated;
grant select on my_missing, my_shelf to authenticated;
