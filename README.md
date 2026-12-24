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

## Scanner
La caméra exige HTTPS, sauf sur `localhost`. Un ISBN inconnu s'associe une fois à un tome, pour ce compte seulement. La table `isbn_miss` compte les codes inconnus : ce sont les premiers à ajouter au catalogue.

## Vérifier
```bash
npm run lint && npm run typecheck && npm test && npm run build
```

Les tests appliquent les vraies migrations sur un Postgres en mémoire, y compris les droits d'accès.

## En production
Le modèle de courriel (`supabase/templates/code.html`) et les réglages de `supabase/config.jsonc` doivent être appliqués au projet Supabase. Sans ce modèle, les gens reçoivent un lien au lieu d'un code et ne peuvent pas se connecter.
