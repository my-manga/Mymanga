# MyManga

Suivi de collection de mangas pour le Québec : les tomes qui te manquent, et leur date de sortie d'ici.

Next.js, TypeScript, Tailwind et Supabase (Postgres et comptes).

## Démarrer en local
Il faut Node 22+ et Docker.

```bash
npm install
npm run db:start                 # affiche la clé « Publishable »
cp .env.example .env.local       # colle la clé dans NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
npm run dev
```

Les courriels de connexion locaux arrivent dans http://127.0.0.1:54324. Si le tout premier contient un lien au lieu d'un code, Supabase finissait de démarrer : attends quelques secondes et demande un nouveau code.

## Importer un catalogue
Le dossier `import/` est ignoré par Git : le dépôt est public, garde tes données là.

```bash
npm run import -- --series import/series.csv --tomes import/tomes.csv --dry-run
npm run import -- --series import/series.csv --tomes import/tomes.csv --user ton@courriel
```

- `--dry-run` montre le résultat sans rien enregistrer. L'import se relance sans créer de doublons.
- `--user` suit toutes les séries du fichier et ajoute les tomes de la colonne « Tomes possédés » (`1 à 49, 88 à 110`). Le compte doit déjà exister.
- Colonnes des séries : `Série`, `Éditeur`, `Tomes parus en français`; facultatives : `Édition`, `Tomes possédés`, `Statut de la série`.
- Colonnes des tomes : `Série`, `Éditeur`, `Tome`; facultatives : `Édition`, `Sortie France`, `Sortie Québec`, `Prix QC ($ CA)`, `ISBN`, `Lien d'achat`.
- Date au mois près : écris `2024-12`, pas `2024-12-01`.

## Le catalogue de départ
`catalogue/` contient près de 600 éditions, avec l'éditeur, le nombre de tomes et les ISBN tirés du catalogue de la BnF :

```bash
npm run import -- --series catalogue/series.csv --isbn catalogue/isbn.csv
```

Pour en ajouter ou trouver les nouveaux tomes, écris les titres dans `catalogue/candidats.csv`, puis lance `npm run discover` (une quinzaine de minutes). Si la BnF range la série sous un autre nom, mets-le dans « Titre BnF ». Une série n'est acceptée que si la BnF connaît au moins 85 % de ses tomes chez un éditeur de mangas. Sinon, le rapport explique le refus.

Quand la BnF range mal une édition (plusieurs éditions sous un même titre, tome classé ailleurs), décris-la dans `catalogue/editions.csv` avec ses ensembles ou ses ISBN, puis lance `npm run editions` (moins d'une minute).

L'édition courante s'appelle « Simple » (colonne vide). Les autres portent leur année et leur format, comme « de 2017 ». Relis toujours les ajouts avant de les publier : la BnF range parfois un roman ou une BD sous le même titre. Les cas déjà vus sont dans `scripts/discover.ts`.

La BnF a souvent quelques tomes de retard sur les séries en cours. Corrige alors le nombre dans `series.csv` : l'outil ne le baisse jamais.

## La mise à jour automatique
La fonction Supabase `catalogue` cherche chaque jour à la BnF les prochains tomes des séries qui paraissent encore, puis complète les fiches (auteurs, pages, format, âge conseillé). Dans le doute, elle n'ajoute rien. Elle n'ajoute que des tomes : une nouvelle série passe toujours par `candidats.csv`.

- Règles : `scripts/releases-lib.ts` et `scripts/covers-lib.ts`. Les couvertures absentes de la BnF viennent d'[Inventaire](https://wiki.inventaire.io/wiki/API) : on garde l'adresse de l'image et un lien vers eux, et le CDN évite de les solliciter à chaque visite. Après un changement, `npm run function` refait `supabase/functions/catalogue/index.js`, à déployer avec `deno.json`, sans vérification de jeton : la fonction n'accepte aucune donnée et la base limite chaque série à une recherche par 20 heures.
- Troisième source : [Open Library](https://openlibrary.org/dev/docs/api/covers), par le numéro `volume_isbn.cover_id`, rempli à la main après vérification (une même image sert parfois à toute une série).
- Fichiers : chaque couverture de la BnF ou choisie à la main est dans `public/couvertures`, en petit (`p`) et en grand (`g`), sous un nom qui change avec l'image. `src/lib/covers.json` donne le fichier de chaque tome, sa source et sa date de récupération. `npm run couvertures` ajoute les nouveaux tomes, trois requêtes à la fois avec des pauses, et s'arrête au premier refus; `.github/workflows/couvertures.yml` le fait chaque mardi.
- Secours : un tome absent de la liste passe par `/couverture/…`, qui prend l'image à la source sur demande. C'est le cas d'un tome ajouté depuis moins d'une semaine, et des images d'Inventaire et d'Open Library, qu'on ne copie pas. Seul le CDN les garde. Ne pas y remettre `force-cache` : chaque tranche de 8 Ko compte dans les 200 000 écritures gratuites de Vercel.
- Image introuvable ou fausse partout : la déposer dans `public/couvertures/<isbn>.webp` (ou `tome-<id>.webp`), puis lancer `npm run couvertures`. Ces images viennent surtout des fiches d'Archambault, cherchées à la main par ISBN; elles appartiennent à l'éditeur et sont retirées sur demande. Un tirage à autocollant de prix va dans `src/lib/promo-covers.ts`.
- Catalogue : `src/lib/cards.ts` le prépare une fois par jour. Une nouvelle série paraît dans les listes le lendemain au plus tard; la collection, les achats et les envies lisent toujours la base.
- Horaire : `supabase/planification.sql`, à exécuter une fois dans l'éditeur SQL du projet.
- Suivi : les journaux de la fonction donnent le nombre de tomes ajoutés à chaque passage.

## Dates et prix du Québec
`npm run librairie -- import/fichier.csv` charge le fichier remis par leslibraires.ca : une colonne ISBN, puis la date de parution, le prix, ou les deux. Relançable : la dernière valeur remplace l'ancienne. Leurs conditions interdisent d'extraire ces données du site sans leur accord.

Sans fichier, les dates et les prix du Québec viennent des listes publiques d'Interforum Canada, distributeur de Kurokawa, Ki-oon et Kbooks entre autres (`scripts/interforum-lib.ts`). La fonction `catalogue` lit une page aux deux heures, jamais plus, et ne garde que l'ISBN, la date et le prix. Leur API est fermée : on ne l'utilise pas. Prologue interdit la rediffusion sans autorisation et Hachette Canada ne publie qu'une sélection : ces deux sources sont exclues.

Archambault donne le mois de sortie et la Librairie du Portage, un jour (`scripts/shops-lib.ts`). Ce jour est parfois celui d'une sortie reportée : on le garde seulement s'il est passé et si Archambault donne le même mois. La fonction `librairies` les cherche par ISBN le lundi, deux à la fois : les tomes récents sans date sûre, et ceux déjà datés par ces librairies jusqu'à 120 jours après la sortie. Cette lecture automatique ne garde que l'ISBN, la date et le prix; les couvertures hébergées, elles, sont choisies à la main (voir plus haut). Au premier refus (401, 403, 429), le site entre dans `shop_stopped` et n'est plus lu; supprimer la ligne pour reprendre. Après un changement : `npm run function:librairies`, puis déployer `index.js` avec `deno.json`, sans vérification de jeton.

## Compléter les ISBN
```bash
npm run isbn -- --dry-run
npm run isbn
```

Cherche les ISBN manquants dans le catalogue de la Bibliothèque nationale de France (Licence Ouverte : garder la mention de la source sur `/confidentialite`). Seules les éditions « Simple » sont traitées. Dans le doute, l'outil laisse un trou et l'explique. Un ISBN saisi à la main n'est jamais remplacé.

## Liens d'achat
Les tomes manquants renvoient à leslibraires.ca par ISBN. Pour toucher la redevance : crée un compte client, coche la participation au [programme d'affiliation](https://www.leslibraires.ca/affiliation), puis mets ton identifiant dans `LESLIBRAIRES_AFFILIATE_ID`. La mention « Lien affilié » s'affiche alors toute seule.

Amazon.ca est le deuxième choix, avec l'identifiant de suivi dans `AMAZON_ASSOCIATE_TAG`. Amazon [interdit ses liens affiliés dans les courriels](https://associates.amazon.ca/help/node/topic/GQ5CMSPVXBXSFDFV) : les alertes ne contiennent donc que leslibraires.ca et le lien vers la fiche.

Les chapitres numériques renvoient à Kobo. Ils sont inscrits à la main dans `src/lib/chapters.ts`, rangés par tome, avec des bornes vérifiées seulement. Pour la redevance : mets dans `KOBO_AFFILIATE_LINK` le début d'un lien généré par Rakuten Advertising, jusqu'à `murl=` compris.

Les conditions d'utilisation de leslibraires.ca et d'Amazon interdisent l'accès automatisé et l'extraction de données : ne lis pas leurs prix ou leurs dates par script sans entente écrite.

## Scanner
La caméra exige HTTPS, sauf sur `localhost`. Un ISBN inconnu s'associe une fois à un tome, pour ce compte seulement. La table `isbn_miss` compte les codes inconnus : ce sont les premiers à ajouter au catalogue.

## Contributions
Un utilisateur peut ajouter le tome qui suit le dernier (trois par série et 40 au total par mois), noter une date de sortie d'ici et demander une série. Une date notée par deux comptes s'affiche pour tous, « à confirmer ». `volume_added` garde qui a ajouté quel tome, et `npm run catalogue` affiche les séries demandées.

## Hors ligne
`public/sw.js` garde une copie de la collection et de la liste d'achats, en lecture seule. Elle est mise à jour à chaque visite et effacée à la déconnexion. Elle ne marche qu'en HTTPS ou sur `localhost`.

## Application Android

`android/` bâtit un fichier installable qui ouvre le site en plein écran (Trusted Web Activity). Le site change, l'application suit sans nouveau fichier.

```
MYMANGA_CLE=chemin/mymanga.jks MYMANGA_CLE_MDP=… gradle -p android assembleRelease
```

Copier ensuite `app-release.apk` vers `public/mymanga.apk`. La clé reste hors du dépôt : une autre clé obligerait à désinstaller, puis à changer l'empreinte dans `public/.well-known/assetlinks.json`.

## Changer d'adresse
Chaque changement oblige les membres à se reconnecter et à réactiver leurs notifications. Dans cet ordre :

1. Ajoute le domaine au projet Vercel, puis l'enregistrement DNS demandé. Attends que le site réponde à la nouvelle adresse.
2. Dans Supabase, « Authentication », « URL Configuration » : mets la nouvelle adresse dans « Site URL » et ajoute son `/auth/callback` dans « Redirect URLs », sans retirer l'ancien.
3. Change `SITE_URL` dans Vercel (production), puis publie. Ne redirige pas l'ancienne adresse : les applications pas encore mises à jour s'ouvrent dessus.
4. Déploie la fonction `notifications`, puis demande aux membres d'installer la nouvelle application par-dessus l'ancienne.

## Vérifier
```bash
npm run lint && npm run typecheck && npm test && npm run build
```

Les tests appliquent les vraies migrations sur un Postgres en mémoire, y compris les droits d'accès.

## Sauvegarder
Le forfait gratuit de Supabase n'inclut pas de sauvegarde. Avec la `DATABASE_URL` du projet dans `.env.local` :

```bash
npm run backup
npm run backup -- restore chemin/du/fichier.json.gz
```

- La copie va dans le dossier `MyManga-sauvegardes` de ton compte sur l'ordinateur, ou dans `BACKUP_DIR`. Les copies de plus de 30 jours s'effacent, sauf les 3 plus récentes.
- Elle contient les courriels des membres : garde ce dossier privé, sur un disque chiffré.
- La restauration demande une base neuve avec les migrations appliquées (`npm run setup -- --tables`), et refuse d'écraser des données. Tout le monde devra se reconnecter.

Sur Windows, `Installer MyManga.cmd` planifie la copie chaque soir à 20 h, ou dès que l'ordinateur se rallume. La même tâche ajoute ensuite les nouveaux tomes de `catalogue/` publiés dans `main` (`npm run catalogue`). Le résultat est dans `sauvegarde.log`.

## Mettre en ligne
1. **Supabase :** crée un projet dans la région Canada (Central).
2. **Sur ton PC Windows :** [télécharge le projet](https://github.com/my-manga/Mymanga/archive/refs/heads/main.zip), décompresse-le dans un dossier que tu gardes, puis double-clique sur `Installer MyManga.cmd`. Il demande l'adresse de la base (bouton « Connect », puis « Session pooler »). Il crée ensuite les tables, charge le catalogue et planifie la sauvegarde chaque soir. Ailleurs que sur Windows : `npm install && npm run setup`, sans la planification.
3. **Vercel :** importe le dépôt avec deux variables, `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. L'app roule à Montréal (`vercel.json`). Le forfait gratuit est réservé à un usage non commercial.
4. **Retour de connexion :** dans Supabase, « Authentication », puis « URL Configuration », mets l'adresse du site dans « Site URL » et `https://ton-site/auth/callback` dans « Redirect URLs ».

L'app fonctionne à partir d'ici, pour toi. Le courriel par défaut de Supabase contient un lien, qui s'ouvre dans n'importe quel navigateur. Il est limité à quelques envois par heure et aux membres de ton équipe Supabase.

**Avant d'inviter d'autres gens :**
- Configure un SMTP dans Supabase, colle `supabase/templates/code.html` dans les modèles « Confirm signup » et « Magic link », et règle le code à 6 chiffres. Sur iPhone, un code marche dans l'app installée; un lien ouvrirait Safari.
- Remplis `NEXT_PUBLIC_CONTACT_EMAIL` et fais valider la page `/confidentialite`.

**Application :** le site s'installe depuis `/application`. Les notifications partent de la fonction `supabase/functions/notifications` (`npm run function:notifications` pour la rebâtir), appelée chaque heure par `supabase/planification.sql` et juste après une activation. Elle crée sa paire de clés au premier passage et la garde dans `push_key` : ne vide pas cette table, tous les appareils devraient se réabonner.

**Courriels d'alerte, plus tard :** vérifie ton domaine chez Resend et remplis les variables d'alertes de `.env.example`. Vercel appelle `/api/cron/alertes` chaque jour vers 8 h ou 9 h. Tant qu'il manque une variable, rien n'est envoyé.
