-- Catalogue plus propre : fin des séries, traducteurs retirés des auteurs, noms d'édition lisibles.

-- « de 2014, 21 cm » : le format n'aide personne à choisir. La fiche du tome l'affiche déjà.
update edition set name = regexp_replace(name, ', \d+ cm$', '') where name ~ '^de \d{4}, \d+ cm$';

-- Les notices récentes de la BnF ne disent plus toujours qui traduit : on écarte les traducteurs déjà connus.
create function translators() returns text[] language sql immutable set search_path = public as $$
  select array['Akinori Matsumoto', 'Alexandre Tisserand', 'Alice Lacroix', 'Anaïs Koechlin', 'Anne-Sophie Thévenon', 'Arnaud Takahashi', 'Atomic Panda', 'Aurore Galy', 'Benjamin Moro', 'Damien Guinois', 'Djamel Rabahi', 'Fabien Vautrin', 'Fédoua Lamodière', 'Guillaume Abadie', 'Jacques Lalloz', 'Julien Favereau', 'Julien Pouly', 'Kaeja Park', 'Kureha', 'Laurence Gillet', 'Laurent Latrille', 'Lilian Lebrun', 'Makoto Ikebe', 'Martin Berberian', 'Misato Kakizaki', 'Myloo Anhmet', 'Nathalie Lejeune', 'Nathalie Martinez', 'Nathalie Terisse', 'Pascale Simon', 'Pétronille', 'Rosalys', 'Ryōko Akiyama', 'Shinya Seto', 'Stéphane Peschard', 'Sylvain Chollet', 'Sylvain Samson', 'Sylviane Guyader', 'Sébastien Agogué', 'Sébastien Bigini', 'Sébastien Gesell', 'Tarō Ochiai', 'Thibaud Desbief', 'Vanessa Saccardo Nakamura', 'Vincent Marcantognini', 'Vincent Zouzoulkovsky', 'Xavière Daumarie', 'Yohan Leclerc']
$$;
create function drop_translators() returns trigger
language plpgsql set search_path = public as $$
begin
  new.authors := nullif(array(select a from unnest(new.authors) with ordinality as x(a, n) where a <> all (translators()) order by n), '{}');
  return new;
end $$;
create trigger volume_isbn_authors before insert or update of authors on volume_isbn
  for each row when (new.authors is not null) execute function drop_translators();
update volume_isbn set authors = authors where authors && translators();

-- Fin des séries : une vérification par semaine.
create table catalogue_job (name text primary key, ran_at timestamptz not null);
alter table catalogue_job enable row level security;

create function claim_endings() returns table (id bigint, title text, top integer)
language plpgsql security definer set search_path = public as $$
begin
  insert into catalogue_job as j values ('fins', now())
    on conflict (name) do update set ran_at = now() where j.ran_at < now() - interval '7 days';
  if not found then return; end if;
  return query select e.id, s.title, max(floor(v.number))::integer from edition e join series s on s.id = e.series_id join volume v on v.edition_id = e.id
    where e.status = 'ongoing' and v.number is not null group by e.id, s.title having max(v.number) > 1;
end $$;

create function save_endings(ids bigint[]) returns integer
language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update edition set status = 'finished' where id = any (ids) and status = 'ongoing';
  get diagnostics changed = row_count;
  return changed;
end $$;

-- En cas de panne de la source, on réessaie au prochain passage plutôt que dans une semaine.
create function retry_endings() returns void language sql security definer set search_path = public as $$
  delete from catalogue_job where name = 'fins'
$$;
revoke execute on function claim_endings(), save_endings(bigint[]), retry_endings() from public, anon, authenticated;
grant execute on function claim_endings(), save_endings(bigint[]), retry_endings() to service_role;

-- Un tome de plus dans une série dite terminée : elle ne l'était pas.
create function reopen_edition() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update edition set status = 'ongoing' where id = new.edition_id and status = 'finished'
    and new.number > (select max(number) from volume where edition_id = new.edition_id and id <> new.id);
  return new;
end $$;
revoke execute on function reopen_edition() from public, anon, authenticated;
create trigger volume_reopens after insert on volume for each row when (new.number is not null) execute function reopen_edition();

-- Terminées selon Wikipédia (nombre de tomes et date du dernier), sans date de fin à Wikidata.
update edition e set status = 'finished' from series s
where s.id = e.series_id and e.name = 'Simple' and (s.title, (select max(v.number) from volume v where v.edition_id = e.id)) in (
  ('Kaiju n° 8', 16), ('My Hero Academia', 42), ('Magi - The Labyrinth of Magic', 37), ('Mob Psycho 100', 16),
  ('Alice in Borderland', 18), ('Judge', 6), ('Edens Zero', 33));
