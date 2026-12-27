-- Montrer sa liste d'envies à ses proches : un lien secret, que la personne active et coupe elle-même.
create table wish_share (
  user_id    uuid primary key references auth.users on delete cascade,
  token      uuid not null unique default gen_random_uuid(),
  name       text check (length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
alter table wish_share enable row level security;
create policy own_rows on wish_share to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on wish_share from anon, authenticated;
grant select, delete on wish_share to authenticated;
grant insert (user_id, name), update (user_id, name) on wish_share to authenticated;  -- le jeton est toujours tiré au hasard

-- Le seul chemin public : sans le bon jeton, rien. Ne donne ni compte, ni courriel, ni collection.
create function shared_wishes(link uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', h.name, 'wishes', coalesce((
    select jsonb_agg(jsonb_build_object('volume_id', v.id, 'edition_id', e.id, 'title', s.title, 'edition_name', e.name, 'number', v.number,
      'label', v.label, 'isbn13', b.isbn13, 'price_cents', p.price_cents, 'price_from', p.price_from) order by s.title, e.id, v.number, v.id)
    from wish w
    join volume v on v.id = w.volume_id
    join edition e on e.id = v.edition_id
    join series s on s.id = e.series_id
    left join best_isbn b on b.volume_id = v.id
    left join lateral (
      select f.price_cents, r.name as price_from from offer f join retailer r on r.id = f.retailer_id
      where f.volume_id = v.id and f.price_cents is not null and r.name in ('leslibraires.ca', 'Interforum Canada') and f.checked_at > now() - interval '60 days'
      order by r.name = 'leslibraires.ca' desc limit 1
    ) p on true
    where w.user_id = h.user_id and not exists (select 1 from copy c where c.volume_id = w.volume_id and c.user_id = w.user_id)
  ), '[]'))
  from wish_share h where h.token = link
$$;
revoke execute on function shared_wishes(uuid) from public;
grant execute on function shared_wishes(uuid) to anon, authenticated;
