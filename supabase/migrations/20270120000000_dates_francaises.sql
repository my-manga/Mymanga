-- Jour ou mois de sortie en France de chaque tirage, pris dans deux catalogues libres (Inventaire et Open Library).
-- À ne pas confondre avec listed_on, le jour où la BnF a enregistré le livre, parfois des mois plus tard.
alter table volume_isbn
  add column french_on date,                          -- 1er du mois si precision = month
  add column french_precision text check (french_precision in ('day', 'month')),
  add constraint french_date_whole check ((french_on is null) = (french_precision is null)),
  add constraint french_month_first check (french_precision is distinct from 'month' or extract(day from french_on) = 1);
