-- La fiche d'une série (type, genres, années, présentation), le résumé de chaque tome et la liste d'envies.

-- ---------- Séries : Wikidata (CC0) ----------
alter table series
  add column audience text, add column genres text[] not null default '{}', add column origin text,
  add column started smallint, add column ended smallint,   -- parution d'origine
  add column summary text;                                  -- écrite pour ce site, quand l'éditeur n'en a pas donné

create function claim_series() returns table (id bigint, title text, authors text[])
language plpgsql security definer set search_path = public as $$
begin
  insert into catalogue_job as j values ('séries', now())
    on conflict (name) do update set ran_at = now() where j.ran_at < now() - interval '7 days';
  if not found then return; end if;
  return query select s.id, s.title, coalesce(array_agg(distinct a.name) filter (where a.name is not null), '{}')
    from series s left join edition e on e.series_id = s.id left join volume v on v.edition_id = e.id left join volume_isbn i on i.volume_id = v.id
    left join lateral unnest(i.authors) as a(name) on true
    group by s.id;
end $$;

create function save_series(items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update series s set audience = coalesce(i.audience, s.audience), origin = coalesce(i.origin, s.origin),
    genres = case when cardinality(i.genres) > 0 then i.genres else s.genres end,
    started = coalesce(i.started, s.started), ended = coalesce(i.ended, s.ended)
  from jsonb_to_recordset(items) as i(id bigint, audience text, genres text[], origin text, started smallint, ended smallint)
  where s.id = i.id;
  get diagnostics changed = row_count;
  return changed;
end $$;

create function retry_series() returns void language sql security definer set search_path = public as $$
  delete from catalogue_job where name = 'séries'
$$;

-- ---------- Tomes : le résumé de l'éditeur, transmis par la BnF ----------
alter table volume_isbn add column summary text;
update volume_isbn set detailed_at = null;                  -- toutes les notices sont à relire

create or replace function claim_isbns(wanted integer) returns setof text
language sql security definer set search_path = public as $$
  update volume_isbn t set detailed_at = now()
  where t.isbn13 in (
    select i.isbn13 from volume_isbn i join volume v on v.id = i.volume_id
    where i.detailed_at is null
      or (i.detailed_at < now() - interval '30 days' and (i.authors is null or (i.summary is null and i.published_year >= extract(year from now()) - 1)))
    -- Le premier tome présente la série : il passe d'abord, puis les tomes que quelqu'un possède.
    order by i.detailed_at nulls first,
      coalesce(v.number = 1, false)::int * 2 + exists (select 1 from copy c where c.volume_id = i.volume_id)::int desc, i.isbn13
    limit least(wanted, 60))
  returning t.isbn13
$$;

create or replace function save_details(items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare changed integer;
begin
  update volume_isbn t set pages = coalesce(i.pages, t.pages), height_cm = coalesce(i.height, t.height_cm),
    authors = coalesce(i.authors, t.authors), min_age = coalesce(i.age, t.min_age), summary = coalesce(i.summary, t.summary)
  from jsonb_to_recordset(items) as i(isbn text, pages smallint, height smallint, authors text[], age smallint, summary text)
  where t.isbn13 = i.isbn;
  get diagnostics changed = row_count;
  return changed;
end $$;

revoke execute on function claim_series(), save_series(jsonb), retry_series() from public, anon, authenticated;
grant execute on function claim_series(), save_series(jsonb), retry_series() to service_role;

-- La présentation d'une série est le résumé de son premier tome, de cette édition d'abord. Jamais un tome suivant : il en dirait trop.
create view edition_story with (security_invoker = true) as
select e.id as edition_id, coalesce(t.summary, s.summary) as summary, t.summary is not null as from_publisher, y.first_year, y.last_year
from edition e
join series s on s.id = e.series_id
left join lateral (
  select i.summary from edition o join volume v on v.edition_id = o.id and v.number = 1 join volume_isbn i on i.volume_id = v.id
  where o.series_id = e.series_id and i.summary is not null
  order by o.id = e.id desc, length(i.summary) desc limit 1
) t on true
left join lateral (
  select min(i.published_year) as first_year, max(i.published_year) as last_year
  from volume v join volume_isbn i on i.volume_id = v.id where v.edition_id = e.id
) y on true;
revoke all on edition_story from anon, authenticated;
grant select on edition_story to anon, authenticated;

-- ---------- Liste d'envies ----------
-- La table existe depuis le socle, avec ses droits. Il lui manquait la date.
alter table wish add column created_at timestamptz not null default now();

-- Un tome acheté sort de la liste tout seul.
create view my_wishes with (security_invoker = true) as
select w.volume_id, v.edition_id, s.title, e.name as edition_name, v.number, v.label, b.isbn13, p.price_cents, p.price_from, w.created_at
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
where w.user_id = auth.uid() and not exists (select 1 from copy c where c.volume_id = w.volume_id and c.user_id = w.user_id);
revoke all on my_wishes from anon, authenticated;
grant select on my_wishes to authenticated;

-- ---------- Présentations écrites pour ce site ----------
-- Elles servent seulement quand la BnF n'a pas le résumé du premier tome.
update series s set summary = p.text from (values
  ('Detective Conan', 'Shinichi Kudo, lycéen et détective de génie, est empoisonné par de mystérieux hommes en noir et se réveille dans le corps d''un enfant. Sous le nom de Conan Edogawa, il résout des enquêtes en secret tout en cherchant ceux qui l''ont rapetissé.'),
  ('Bleach', 'Ichigo Kurosaki voit les fantômes depuis toujours. Quand il reçoit les pouvoirs de Rukia, une shinigami, il doit protéger les vivants des esprits dévoreurs d''âmes et découvre tout un monde de l''au-delà.'),
  ('Naruto', 'Naruto, orphelin turbulent mis à l''écart par son village, porte en lui un redoutable démon renard. Il rêve de devenir Hokage, le plus grand des ninjas, pour que tout le monde le reconnaisse enfin.'),
  ('Initial D', 'Takumi livre le tofu de son père au petit matin sur les routes du mont Akina. Sans le savoir, il est devenu un pilote hors pair, et les meilleurs coureurs de montagne veulent tous l''affronter.'),
  ('Haikyu !!', 'Shoyo Hinata est petit, mais il saute haut et ne vit que pour le volley. Au lycée Karasuno, il doit faire équipe avec Kageyama, le passeur surdoué qui l''avait écrasé au collège.'),
  ('My Hero Academia', 'Dans un monde où presque tout le monde naît avec un pouvoir, Izuku Midoriya n''en a aucun. Sa rencontre avec All Might, le plus grand des héros, lui ouvre les portes de la prestigieuse académie Yuei.'),
  ('Ranma 1/2', 'Depuis qu''il est tombé dans une source maudite, Ranma se transforme en fille au contact de l''eau froide. Ses fiançailles arrangées avec Akane, qui déteste les garçons, n''arrangent rien.'),
  ('Yu-Gi-Oh !', 'Yugi, un garçon timide passionné de jeux, reconstitue un mystérieux puzzle égyptien. Un esprit joueur s''éveille en lui et défie ceux qui trichent ou s''en prennent à ses amis.'),
  ('Hunter x Hunter', 'Gon quitte son île pour devenir Hunter comme son père, qu''il n''a jamais connu. L''examen est réputé mortel, et il s''y fait trois amis : Kirua, Kurapika et Leolio.'),
  ('Samurai Deeper Kyo', 'Quatre ans après la bataille de Sekigahara, la chasseuse de primes Yuya croise Kyoshiro, un doux vendeur de remèdes. En lui sommeille Kyo aux yeux de démon, le plus redouté des sabreurs.'),
  ('Ao Ashi', 'Ashito joue au football par instinct dans une petite ville de province. Repéré par l''entraîneur des jeunes d''un grand club de Tokyo, il doit tout réapprendre pour espérer devenir professionnel.'),
  ('Hana Yori Dango', 'Tsukushi, d''un milieu modeste, fréquente un lycée de riches héritiers dominé par quatre garçons, le F4. Le jour où elle leur tient tête, elle devient leur cible et attire l''attention de leur chef.'),
  ('Blue Lock', 'Pour gagner la Coupe du monde, le Japon enferme trois cents jeunes attaquants dans un centre d''entraînement impitoyable. Yoichi Isagi doit y éveiller son égoïsme de buteur, car un seul en sortira vainqueur.'),
  ('Food Wars', 'Soma cuisine depuis l''enfance dans le petit restaurant de son père. Il est envoyé à Totsuki, une école d''élite où les différends se règlent en duels culinaires et où presque personne n''obtient son diplôme.'),
  ('Twin Star Exorcists', 'Rokuro ne veut plus être exorciste depuis un drame. Sa rencontre avec Benio, une combattante acharnée, change tout : une prophétie les destine à donner naissance au plus puissant des exorcistes.'),
  ('One-Punch Man', 'Saitama s''est tellement entraîné qu''il gagne tous ses combats d''un seul coup de poing. Devenu le plus fort des héros, il s''ennuie à mourir et personne ne sait qui il est.'),
  ('Fire Force', 'Des gens s''embrasent sans raison et deviennent des torches humaines. Shinra, dont les pieds s''enflamment, rejoint une brigade spéciale pour les arrêter et découvrir la vérité sur la mort de sa famille.'),
  ('Beck', 'Yukio, un adolescent sans histoire, sauve un étrange chien et rencontre son maître, le guitariste Ryusuke. Il découvre le rock, apprend la guitare et se joint à un groupe promis à un drôle de destin.'),
  ('Seraph of the End', 'Un virus a tué presque tous les adultes et les vampires ont asservi les enfants. Yuichiro, seul à s''être échappé, rejoint l''armée humaine pour venger les siens.'),
  ('Coq de combat', 'Ryo, élève modèle, tue ses parents et se retrouve en maison de correction. Pour survivre dans ce monde brutal, il apprend le karaté et se transforme en bête de combat.'),
  ('Angel Heart', 'Glass Heart, une jeune tueuse, tente de mettre fin à ses jours et reçoit une greffe du cœur. Guidée par les souvenirs de la donneuse, elle part à la recherche de Ryo Saeba. Un univers parallèle à celui de City Hunter.'),
  ('City Hunter', 'À Shinjuku, Ryo Saeba est le nettoyeur qu''on appelle quand il n''y a plus d''espoir. Tireur infaillible et coureur de jupons incorrigible, il fait équipe avec Kaori, qui le ramène à l''ordre à coups de massue.'),
  ('Shaman King', 'Yoh, un garçon nonchalant, est un shaman : il fait le lien entre les vivants et les morts. Avec l''esprit du samouraï Amidamaru, il participe au tournoi qui désignera le roi des shamans.'),
  ('Slam Dunk', 'Hanamichi Sakuragi, voyou au cœur tendre, s''inscrit au basket pour impressionner une fille. Lui qui n''y connaît rien se découvre un vrai talent, et une rivalité avec le froid Rukawa.'),
  ('Golden Kamui', 'Hokkaido, début du 20e siècle. Un ancien soldat surnommé l''Immortel et une jeune Aïnoue cherchent un trésor dont la carte est tatouée sur le corps de prisonniers évadés.'),
  ('Jujutsu Kaisen', 'Pour sauver ses amis, Yuji avale le doigt d''un démon légendaire et devient son hôte. Condamné à mort, il obtient un sursis le temps de retrouver les autres doigts, et entre à l''école d''exorcisme.'),
  ('Sawako', 'Avec ses longs cheveux noirs et son air lugubre, Sawako fait peur à toute sa classe. Kazehaya, le garçon le plus populaire, est le premier à lui parler gentiment et à l''aider à se faire des amis.'),
  ('Hajime no Ippo', 'Ippo, lycéen timide et souffre-douleur, est sauvé par un boxeur. Il découvre la force de ses poings et entre dans un club de boxe pour répondre à une question : c''est quoi, être fort ?'),
  ('Darwin''s Game', 'Kaname accepte une invitation à un jeu sur son téléphone et se retrouve dans de vrais duels à mort. Chaque joueur y reçoit un pouvoir, et il est impossible d''abandonner.'),
  ('Kuroko''s Basket', 'Kuroko passe si inaperçu qu''on l''oublie sur le terrain. C''est pourtant l''ancien sixième homme d''une équipe de prodiges, et il veut les battre un à un avec Kagami, tout juste rentré des États-Unis.'),
  ('Vinland Saga', 'Thorfinn, fils d''un grand guerrier, grandit parmi les Vikings qui ont tué son père et attend l''heure de sa vengeance. Une fresque sur la violence et sur ce qui peut lui donner un sens.'),
  ('World Trigger', 'Des créatures venues d''un autre monde attaquent la ville par des portails, et l''organisation Border les repousse. Osamu, une recrue moyenne, se lie avec Yuma, un étrange élève qui vient de l''autre côté.'),
  ('UQ Holder !', 'Tota rêve de gravir la tour qui relie la Terre à l''espace. Devenu immortel grâce à la vampire Yukihime, il rejoint une société secrète d''immortels. L''histoire se passe des années après Negima.'),
  ('Kaguya-sama : love is war', 'Kaguya et Miyuki, les deux génies du conseil des élèves, s''aiment sans oser le dire. Pour chacun, avouer le premier serait perdre : commence alors une guerre psychologique aussi brillante que ridicule.'),
  ('Basara', 'Dans un Japon futur devenu désert, une prophétie annonce l''enfant qui libérera le peuple. Quand son frère jumeau est tué, Sarasa prend sa place et son identité pour mener la révolte.'),
  ('Valkyrie Apocalypse', 'Les dieux ont décidé d''en finir avec l''humanité. Une valkyrie obtient un dernier recours : treize duels entre les dieux et les plus grands champions humains de l''histoire.'),
  ('Undead Unluck', 'Fuuko porte malheur à tous ceux qu''elle touche. Andy, lui, ne peut pas mourir et cherche justement une fin digne de ce nom. Ensemble, ils deviennent la proie d''une organisation qui chasse les gens comme eux.'),
  ('Bungo Stray Dogs', 'Chassé de son orphelinat, Atsushi est recruté par une agence de détectives aux pouvoirs étranges. Ses membres et leurs ennemis portent le nom de grands écrivains.'),
  ('Noragami', 'Yato, dieu sans temple et sans le sou, accepte n''importe quel petit boulot pour cinq yens. Hiyori, une lycéenne, le croise lors d''un accident, et son âme se met à quitter son corps.'),
  ('Komi cherche ses mots', 'Komi est admirée de toute l''école, mais elle est incapable de parler aux autres. Tadano, son voisin de classe, découvre son secret et l''aide à atteindre son but : se faire cent amis.'),
  ('Sayonara Monsieur Désespoir', 'Le professeur Itoshiki voit tout en noir et cherche sans cesse à en finir. Sa classe réunit des élèves aux manies toutes plus étranges, dont une fille d''un optimisme à toute épreuve. Une satire mordante de la société.'),
  ('MPD-Psycho', 'Un policier aux personnalités multiples enquête sur des meurtres particulièrement macabres. Plusieurs tueurs ont un point commun : un code-barres dans l''œil. Une série dure, pour un public averti.'),
  ('Mushoku Tensei', 'Un homme sans emploi et reclus meurt en sauvant des inconnus, puis renaît dans un monde de magie avec tous ses souvenirs. Devenu Rudeus, il se promet de ne pas gâcher sa deuxième vie.'),
  ('Dorohedoro', 'Caiman a une tête de lézard et aucun souvenir. Avec son amie Nikaido, il traque dans les rues de Hole les mages qui viennent y faire leurs expériences, pour retrouver celui qui lui a jeté ce sort.'),
  ('Terra Formars', 'Pour rendre Mars habitable, on y a envoyé des algues et des cafards. Des siècles plus tard, les insectes ont évolué en monstres humanoïdes, et des humains modifiés doivent aller les affronter.'),
  ('The Heroic Legend of Arslan', 'Le jeune prince Arslan voit l''armée de son père anéantie dès sa première bataille. Avec une poignée de compagnons, il doit reconquérir son royaume et décider quel roi il veut être.'),
  ('Fruits Basket', 'Tohru, orpheline au grand cœur, est hébergée par la famille Soma. Elle découvre leur secret : certains se changent en animaux du zodiaque chinois quand une personne de l''autre sexe les prend dans ses bras.'),
  ('Solo Leveling', 'Sung Jinwoo est le plus faible des chasseurs qui affrontent les monstres des donjons. Laissé pour mort, il se réveille avec un pouvoir unique : il est le seul à pouvoir monter de niveau.'),
  ('Le chef de Nobunaga', 'Ken, un cuisinier de notre époque, se réveille en plein Japon des guerres civiles sans aucun souvenir, sauf ses recettes. Son talent attire l''attention du seigneur Oda Nobunaga.'),
  ('Chainsaw Man', 'Denji, criblé de dettes, chasse les démons avec Pochita, son chien-tronçonneuse. Tué puis ramené à la vie par lui, il devient l''Homme à la tronçonneuse et travaille pour la sécurité publique.'),
  ('Beastars', 'Dans un monde d''animaux civilisés, un élève herbivore est dévoré à l''institut Cherryton. Legoshi, un grand loup timide, lutte contre son instinct au moment où il tombe sous le charme d''une lapine naine.'),
  ('Moriarty', 'Et si le grand ennemi de Sherlock Holmes avait eu ses raisons? Dans l''Angleterre victorienne, William James Moriarty organise des crimes parfaits pour renverser une noblesse qui écrase le peuple.'),
  ('Karakuri Circus', 'Masaru, riche héritier de onze ans, est pourchassé pour sa fortune. Il est sauvé par Narumi, qui doit faire rire pour rester en vie, et par Shirogane, une marionnettiste venue le protéger.'),
  ('Please save my earth', 'Sept jeunes Japonais font les mêmes rêves : ils y sont des scientifiques venus d''ailleurs qui observaient la Terre depuis la Lune. Ces souvenirs d''une vie antérieure vont bouleverser leur présent.'),
  ('Nana', 'Deux jeunes femmes de vingt ans portent le même prénom et se rencontrent dans le train pour Tokyo. L''une suit son amoureux, l''autre veut réussir avec son groupe punk. Elles deviennent colocataires et inséparables.'),
  ('Black Cat', 'Train était l''assassin numéro un d''une organisation secrète. Devenu un chasseur de primes insouciant, il parcourt le monde avec Sven et la jeune Eve, mais son passé le rattrape.'),
  ('Boruto', 'Naruto est devenu Hokage et n''a plus guère de temps pour les siens. Son fils Boruto, doué et rebelle, veut tracer sa propre voie de ninja, sans être seulement le fils du héros.'),
  ('Fate Stay Night', 'Shiro est entraîné malgré lui dans la guerre du Graal, où sept mages s''affrontent avec l''aide de héros légendaires. À ses côtés combat Saber, une chevaleresse aussi droite que redoutable.'),
  ('Barakamon', 'Après avoir frappé un critique, un jeune calligraphe est envoyé réfléchir sur une petite île. Ses habitants, et surtout la petite Naru, vont bousculer sa solitude et son art.'),
  ('Overlord', 'À la fermeture de son jeu en ligne préféré, un joueur reste connecté jusqu''à la fin. Il se retrouve prisonnier d''un monde bien réel, dans le corps d''un puissant mage squelette servi par des monstres dévoués.'),
  ('Peach Girl', 'Avec sa peau bronzée et ses cheveux clairs, Momo passe à tort pour une fille facile. Elle aime Toji en secret, mais sa fausse amie Sae fait tout pour lui prendre ce qu''elle désire.'),
  ('Mashle', 'Dans un monde où la magie fait loi, Mash n''en a aucune. Il compense par des muscles hors du commun et entre dans une école de magie pour garder sa vie tranquille avec son père adoptif.'),
  ('Otomen', 'Asuka est l''image même du garçon viril, champion de kendo. En secret, il adore la couture, les sucreries et les histoires d''amour. Sa rencontre avec Ryo, une fille pas très délicate, va tout compliquer.'),
  ('Special A', 'Hikari est deuxième en tout depuis l''enfance, toujours derrière Kei. Elle ne pense qu''à le battre, sans remarquer que lui est amoureux d''elle.'),
  ('Spy x Family', 'L''espion Twilight doit se fabriquer une famille pour une mission. Il adopte Anya et épouse Yor, sans savoir que la première lit dans les pensées et que la seconde est une tueuse à gages.'),
  ('Les liens du sang', 'Seiichi, treize ans, mène une vie ordinaire avec une mère très présente. Un jour d''été, un geste de sa part révèle un amour étouffant et fait tout basculer. Un drame psychologique signé Shuzo Oshimi.'),
  ('Les carnets de l''apothicaire', 'Mao Mao, apothicaire passionnée de poisons, devient servante au palais impérial. En résolvant discrètement une première affaire, elle attire l''attention du bel intendant Jinshi, qui lui confie d''autres mystères.'),
  ('March comes in like a lion', 'Rei, joueur professionnel de shogi à dix-sept ans, vit seul et coupé des autres. Trois sœurs du quartier voisin lui ouvrent leur porte et, peu à peu, il réapprend à vivre.'),
  ('Akane-banashi', 'Le père d''Akane, conteur de rakugo, est renvoyé de son école le jour de son grand examen. Elle décide de monter sur scène à son tour pour prouver la valeur de l''art de son père.'),
  ('Kaiju n° 8', 'Kafka nettoie les restes des monstres géants qui attaquent le Japon, faute d''avoir pu entrer dans les forces de défense. Alors qu''il retente sa chance, il acquiert le pouvoir de devenir lui-même un kaiju.'),
  ('Mob Psycho 100', 'Mob possède de prodigieux pouvoirs psychiques, mais il ne rêve que d''une vie normale. Il refoule ses émotions, car si elles débordent, tout explose. Son maître Reigen, lui, est un charmant escroc.'),
  ('Vigilante - My Hero Academia Illegals', 'Koichi rend de petits services grâce à un pouvoir modeste, sans être un vrai héros. Avec une chanteuse de rue et un justicier brutal, il protège son quartier en dehors de la loi. L''histoire précède My Hero Academia.'),
  ('Frieren', 'Le roi des démons est vaincu et l''aventure est terminée. Pour l''elfe Frieren, qui vit des siècles, dix ans ne sont rien. À la mort du héros, elle comprend qu''elle l''a trop peu connu et reprend la route.'),
  ('D.N.Angel', 'À quatorze ans, Daisuke découvre le secret de sa famille : dès qu''il pense à celle qu''il aime, il se transforme en Dark, un légendaire voleur d''œuvres d''art.'),
  ('Gokusen', 'Yamaguchi, jeune prof de maths idéaliste, hérite d''une classe de voyous. Ses élèves ignorent qu''elle est l''héritière d''un clan de yakuzas et qu''elle sait très bien se faire respecter.'),
  ('Red Eyes Sword', 'Tatsumi arrive à la capitale pour sauver son village de la misère et découvre un empire pourri par la corruption. Il se joint à Night Raid, un groupe d''assassins qui prépare la révolution.'),
  ('ReLIFE', 'Arata, vingt-sept ans, ne trouve plus de travail. On lui propose une expérience : retrouver l''apparence de ses dix-sept ans et refaire une année de lycée pour repartir du bon pied.'),
  ('Devils'' Line', 'Des vampires vivent cachés parmi les humains. Tsukasa, une étudiante, est sauvée par Anzai, un policier à moitié vampire qui lutte contre sa soif, et un amour risqué naît entre eux.'),
  ('Love Hina', 'Keitaro a promis à une fillette de la retrouver à l''université de Tokyo, qu''il n''arrive pas à intégrer. En attendant, il devient gérant d''une pension où ne logent que des filles.'),
  ('Kasane', 'Kasane vit dans l''ombre de sa mère, une actrice d''une grande beauté, et souffre d''un visage que tous rejettent. Un rouge à lèvres légué par sa mère lui permet de voler le visage de celles qu''elle embrasse.'),
  ('Gannibal', 'Un policier s''installe avec sa famille dans un village de montagne isolé. Son prédécesseur a disparu, et tout laisse croire que certains habitants mangent de la chair humaine.'),
  ('A sign of affection', 'Yuki, étudiante sourde de naissance, croise dans le train Itsuomi, un garçon qui parcourt le monde et parle plusieurs langues. Il veut apprendre la sienne, celle des signes.'),
  ('Minuscule', 'Mikochi et Hakumei mesurent neuf centimètres et vivent dans la forêt, au creux d''un arbre. Un quotidien doux fait de cuisine, de bricolage et de rencontres avec les animaux.'),
  ('No guns life', 'Juzo est un ancien soldat dont la tête a été remplacée par un énorme revolver. Il règle les problèmes des humains modifiés de la ville, jusqu''au jour où il doit protéger un enfant en fuite.'),
  ('Tower of God', 'Bam n''a jamais connu que Rachel, sa seule amie. Quand elle disparaît pour gravir la Tour, il la suit. À chaque étage, une épreuve, et au sommet, dit-on, la réponse à tous les désirs.'),
  ('Sweet Home', 'Après la mort de sa famille, Hyun emménage seul dans un vieil immeuble. Des gens se mettent alors à se transformer en monstres nés de leurs désirs, et les résidents doivent s''unir pour survivre.'),
  ('Made in Abyss', 'Au bord de l''Abysse, un gouffre immense et inexploré, Rico rêve de retrouver sa mère. Elle y descend avec Reg, un garçon mi-humain mi-machine, en sachant qu''on n''en remonte pas indemne.'),
  ('Master Keaton', 'Taichi Keaton enquête pour une compagnie d''assurances après avoir servi dans les forces spéciales britanniques. Sa vraie passion est l''archéologie, et chaque affaire l''emmène quelque part en Europe ou ailleurs.'),
  ('Otaku otaku', 'Narumi cache à ses collègues sa passion pour les mangas. Au travail, elle retrouve Hirotaka, un ami d''enfance mordu de jeux vidéo. Et si deux otakus formaient le couple idéal?'),
  ('The World is still beautiful', 'Nike, princesse d''un petit pays, a le pouvoir d''appeler la pluie. Elle est envoyée épouser le roi du Soleil, un tyran redouté qui se révèle être un enfant.'),
  ('Les mémoires de Vanitas', 'Dans un Paris du 19e siècle peuplé d''automates et de vampires, Noé rencontre Vanitas, un humain qui possède un grimoire légendaire. Il prétend s''en servir pour soigner les vampires maudits.'),
  ('Your Lie in April', 'Kosei, jeune prodige du piano, n''entend plus les notes depuis la mort de sa mère. Kaori, une violoniste fougueuse et libre, le ramène à la musique et à la vie.'),
  ('L''enfant et le maudit', 'Deux pays se tournent le dos : celui des humains et celui des êtres maudits. Sheeva, une petite fille abandonnée, vit avec le Professeur, une créature cornue qu''elle n''a pas le droit de toucher.'),
  ('The Killer Inside', 'Eiji se réveille auprès d''une inconnue sans aucun souvenir des trois derniers jours. Fils d''un tueur en série, il découvre qu''une autre personnalité prend sa place, et craint d''être un meurtrier.'),
  ('Astro Boy', 'Un savant crée un robot à l''image de son fils disparu, puis l''abandonne. Recueilli par le professeur Ochanomizu, Astro met sa force et son cœur au service de la paix entre humains et robots.'),
  ('Les fleurs du mal', 'Kasuga, amateur de Baudelaire, vole sur un coup de tête les vêtements de sport de la fille qu''il admire. Nakamura l''a vu et lui impose un pacte de plus en plus troublant.'),
  ('Last Hero Inuyashiki', 'Un père de famille malade et ignoré des siens est transformé en machine de guerre après un accident venu du ciel. Il s''en sert pour sauver des vies. Un lycéen, touché lui aussi, choisit de tuer.'),
  ('Parasite', 'Des créatures venues d''on ne sait où prennent le contrôle du cerveau des humains. Celle qui visait Shinichi n''a atteint que sa main droite, et ils doivent maintenant vivre ensemble.'),
  ('Inazuma Eleven', 'Mark, gardien de but passionné, dirige l''équipe de football d''un collège menacée de disparaître. Avec de nouveaux joueurs et des techniques spectaculaires, il vise le tournoi national.'),
  ('Asadora !', 'En 1959, un typhon frappe Nagoya et la jeune Asa se retrouve à bord d''un petit avion avec un ancien pilote. Ce qu''elle aperçoit ce jour-là, une trace gigantesque, va marquer toute sa vie.'),
  ('Saiyuki', 'Un bonze peu commode, un roi des singes affamé et deux compagnons au lourd passé partent vers l''ouest pour empêcher la résurrection d''un démon. Une relecture très libre du Voyage en Occident.'),
  ('Mieruko-chan', 'Miko voit soudain des fantômes monstrueux que personne d''autre ne remarque. Sa seule défense : faire comme si de rien n''était, peu importe ce qui apparaît devant elle.'),
  ('Erased', 'Satoru est ramené malgré lui dans le passé, juste avant les drames. Après un meurtre, il se retrouve à l''école primaire en 1988 et tente de sauver une camarade de classe disparue.'),
  ('Full Metal Panic', 'Sosuke, un jeune mercenaire élevé à la guerre, doit protéger Kaname, une lycéenne, sans se faire remarquer. Il ne connaît rien à la vie civile, et ses réflexes de soldat sèment la pagaille.'),
  ('Innocent', 'Paris, 18e siècle. Charles-Henri Sanson, garçon sensible, est l''héritier d''une lignée de bourreaux. L''histoire inspirée de l''exécuteur qui servira la monarchie, puis la Révolution.'),
  ('Marmalade Boy', 'Les parents de Miki lui annoncent qu''ils divorcent pour échanger leurs conjoints avec un autre couple, et que tous vivront sous le même toit. Elle doit donc cohabiter avec Yuu, aussi charmant qu''agaçant.'),
  ('Fire Punch', 'Dans un monde gelé, Agni peut se régénérer sans fin. Un soldat brûle son village avec des flammes qui ne s''éteignent jamais, et Agni survit, en feu, pour se venger.'),
  ('My Hero Academia - Team Up Mission', 'Les élèves de Yuei partent en mission avec des héros professionnels et des élèves d''autres écoles. Des duos et des trios inattendus, sur un ton léger, en marge de la série principale.'),
  ('A Silent Voice', 'À l''école primaire, Shoya a persécuté Shoko, une élève sourde, avant d''être rejeté à son tour. Des années plus tard, il la retrouve pour lui demander pardon et tenter de réparer.'),
  ('Orange', 'Naho reçoit une lettre écrite par elle-même, dix ans plus tard. Elle y apprend que Kakeru, le nouvel élève, ne sera plus là un jour, et ce qu''elle peut changer pour le sauver.'),
  ('Thermae Romae', 'Lucius, architecte de bains dans la Rome antique, manque d''idées. Il est mystérieusement transporté dans le Japon moderne, où les bains publics et leurs astuces vont relancer sa carrière.'),
  ('My Hero Academia - Smash', 'Les élèves de Yuei comme on ne les a jamais vus : des gags en quelques cases qui parodient les grands moments de My Hero Academia.'),
  ('Ikigami', 'Dans un Japon qui veut rappeler la valeur de la vie, un citoyen sur mille meurt entre dix-huit et vingt-quatre ans. Fujimoto livre les préavis de mort : il reste alors vingt-quatre heures à vivre.'),
  ('Ping Pong', 'Smile et Peco, amis d''enfance, jouent au tennis de table. L''un a un don qu''il refuse d''utiliser, l''autre est trop sûr de lui. Une histoire de talent, d''amitié et de dépassement signée Taiyo Matsumoto.'),
  ('Magic Kaito', 'Kaito, un lycéen doué pour la magie, découvre que son père était le célèbre voleur Kid. Il reprend le costume pour trouver ses assassins. Le personnage croise aussi la route de Detective Conan.'),
  ('Sword Art Online Alternative - Gun Gale Online', 'Complexée par sa grande taille, Karen devient dans un jeu de tir en ligne la minuscule LLENN, vêtue de rose. Rapide et redoutable, elle s''inscrit à une bataille en équipes, le Squad Jam.'),
  ('Hirayasumi', 'Hiroto, vingt-neuf ans et sans souci, hérite de la maison d''une vieille dame devenue son amie. Il y accueille sa cousine venue étudier à Tokyo. Un quotidien tendre et paisible.'),
  ('Kill la Kill', 'Ryuko cherche l''assassin de son père avec une moitié de ciseaux géants pour seul indice. À l''académie Honnoji, les uniformes donnent des pouvoirs, et le sien a sa propre volonté.'),
  ('Amer Béton', 'Blanko et Noiro, deux orphelins, règnent sur les rues de Treasure Town. Quand des yakuzas veulent transformer la ville, leur monde et leur lien sont menacés. Un récit urbain de Taiyo Matsumoto.'),
  ('Act-Age', 'Kei a un talent d''actrice hors du commun et dangereux : elle puise dans ses souvenirs au point de s''y perdre. Un réalisateur la prend sous son aile pour l''emmener au sommet.'),
  ('Quartier lointain', 'Hiroshi, quarante-huit ans, se trompe de train et se retrouve dans son corps de quatorze ans. C''est l''année où son père a quitté la famille : pourra-t-il comprendre, et l''en empêcher? Un classique de Jiro Taniguchi.'),
  ('No Game No Life', 'Sora et Shiro, frère et sœur invincibles aux jeux, sont appelés dans un monde où tout se règle en jouant. L''humanité y est au bord de la défaite : à eux de renverser la partie.'),
  ('Ghost in the shell', 'Dans un futur où les corps sont mécaniques et les cerveaux connectés, le major Motoko Kusanagi dirige une unité d''élite. Elle traque un pirate capable de réécrire les souvenirs.'),
  ('My Hero Academia - Two Heroes', 'All Might et Izuku sont invités sur I-Island, une île de savants où l''on crée l''équipement des héros. Des criminels en prennent le contrôle. L''histoire du premier film.'),
  ('My Hero Academia - Heroes Rising', 'Les élèves de la classe A gardent une petite île paisible quand un criminel aux multiples pouvoirs y débarque, à la recherche d''un enfant. L''histoire du deuxième film.')
) as p(title, text) where s.title = p.title;
