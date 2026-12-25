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
`catalogue/series.csv` contient 207 séries, dont l'éditeur et le nombre de tomes viennent du catalogue de la BnF :

```bash
npm run import -- --series catalogue/series.csv
npm run isbn                     # une dizaine de minutes pour tout le catalogue
```

Pour en ajouter, écris les titres dans `catalogue/candidats.csv`, puis lance `npm run discover` (une dizaine de minutes aussi). Une série n'est acceptée que si la BnF connaît au moins 85 % de ses tomes chez un éditeur de mangas. Sinon, le rapport explique le refus.

La BnF a souvent quelques tomes de retard sur les séries en cours. Corrige alors le nombre dans `series.csv` : l'outil ne le baisse jamais.

## Compléter les ISBN
```bash
npm run isbn -- --dry-run
npm run isbn
```

Cherche les ISBN manquants dans le catalogue de la Bibliothèque nationale de France (Licence Ouverte : garder la mention de la source sur `/confidentialite`). Seules les éditions « Simple » sont traitées. Dans le doute, l'outil laisse un trou et l'explique. Un ISBN saisi à la main n'est jamais remplacé.

## Liens d'achat
Les tomes manquants renvoient à leslibraires.ca par ISBN. Pour toucher la redevance : crée un compte client, coche la participation au [programme d'affiliation](https://www.leslibraires.ca/affiliation), puis mets ton identifiant dans `LESLIBRAIRES_AFFILIATE_ID`. La mention « Lien affilié » s'affiche alors toute seule.

Amazon.ca est le deuxième choix, avec l'identifiant de suivi dans `AMAZON_ASSOCIATE_TAG`. Amazon [interdit ses liens affiliés dans les courriels](https://associates.amazon.ca/help/node/topic/GQ5CMSPVXBXSFDFV) : les alertes ne contiennent donc que leslibraires.ca et le lien vers la fiche.

Leurs conditions d'utilisation interdisent l'accès automatisé et l'extraction de données : ne lis pas leurs prix ou leurs dates par script sans entente écrite.

## Scanner
La caméra exige HTTPS, sauf sur `localhost`. Un ISBN inconnu s'associe une fois à un tome, pour ce compte seulement. La table `isbn_miss` compte les codes inconnus : ce sont les premiers à ajouter au catalogue.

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
- La restauration demande une base neuve avec les migrations appliquées (`npx supabase db push`), et refuse d'écraser des données. Tout le monde devra se reconnecter.

Chaque jour sur Windows, dans PowerShell, à partir du dossier du projet :

```powershell
$a = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c npm run backup" -WorkingDirectory (Get-Location).Path
$t = New-ScheduledTaskTrigger -Daily -At 8pm
$s = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName "MyManga sauvegarde" -Action $a -Trigger $t -Settings $s
```

Si l'ordinateur est fermé à cette heure, la copie se fait au prochain démarrage.

## Mettre en ligne
1. **Supabase :** crée un projet dans la région Canada (Central), puis :
   ```bash
   npx supabase login
   npx supabase link --project-ref TON_PROJET
   npx supabase db push
   ```
2. **Courriel de connexion :** dans Supabase, configure un SMTP (le service par défaut est limité et réservé aux essais). Colle `supabase/templates/code.html` dans les modèles « Confirm signup » et « Magic link », et règle le code à 6 chiffres. Sans ce modèle, les gens reçoivent un lien au lieu d'un code et ne peuvent pas se connecter.
3. **Vercel :** importe le dépôt et ajoute les variables de `.env.example`, sauf `DATABASE_URL`. L'app roule à Montréal (`vercel.json`). Le forfait gratuit est réservé à un usage non commercial.
4. **Catalogue :** mets la `DATABASE_URL` du projet (« Session pooler ») dans `.env.local` sur ton ordinateur, puis lance l'import et `npm run isbn`.
5. **Alertes :** vérifie ton domaine chez Resend et remplis les variables d'alertes. Vercel appelle `/api/cron/alertes` chaque jour vers 8 h ou 9 h. Tant qu'il manque une variable, rien n'est envoyé.

Avant d'inviter d'autres gens, fais valider la page `/confidentialite` et remplis `NEXT_PUBLIC_CONTACT_EMAIL`.
