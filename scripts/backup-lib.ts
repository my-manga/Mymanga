import { gunzipSync, gzipSync } from "node:zlib";

export type Db = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };
type Table = { name: string; columns: string[]; rows: string[] };
type Backup = { format: 1; created_at: string; tables: Table[] };

const BATCH = 2000;
/** Comptes : juste de quoi se reconnecter par code. Les sessions ouvertes ne sont pas copiées. */
const AUTH = ["auth.users", "auth.identities"];

const quote = (name: string) => name.split(".").map((p) => `"${p.replaceAll('"', '""')}"`).join(".");

async function publicTables(db: Db): Promise<string[]> {
  const { rows } = await db.query("select 'public.' || tablename as name from pg_tables where schemaname = 'public' order by 1");
  return rows.map((r) => String(r.name));
}

/** Les colonnes calculées par Postgres ne se restaurent pas. */
async function columns(db: Db, table: string): Promise<string[]> {
  const { rows } = await db.query(
    "select attname as name from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped and attgenerated = '' order by attnum", [quote(table)]);
  return rows.map((r) => String(r.name));
}

export async function dump(db: Db): Promise<Buffer> {
  const tables: Table[] = [];
  // Une seule photo de la base, même si quelqu'un ajoute un tome pendant la copie.
  await db.query("begin isolation level repeatable read read only");
  try {
    for (const name of [...AUTH, ...(await publicTables(db))]) {
      if (!(await db.query("select to_regclass($1) is not null as ok", [quote(name)])).rows[0]!.ok) continue;
      const { rows } = await db.query(`select to_json(t)::text as row from ${quote(name)} t`);
      tables.push({ name, columns: await columns(db, name), rows: rows.map((r) => String(r.row)) });
    }
  } finally {
    await db.query("rollback");
  }
  return gzipSync(JSON.stringify({ format: 1, created_at: new Date().toISOString(), tables } satisfies Backup));
}

export function read(file: Buffer): Backup {
  const backup = JSON.parse(gunzipSync(file).toString("utf8")) as Backup;
  if (backup.format !== 1) throw new Error("Format de sauvegarde inconnu.");
  return backup;
}

export const summary = (b: Backup) => Object.fromEntries(b.tables.filter((t) => t.rows.length > 0).map((t) => [t.name, t.rows.length]));

/** Restaure dans une base neuve, migrations appliquées. Refuse d'écraser quoi que ce soit. */
export async function restore(db: Db, file: Buffer): Promise<Backup> {
  const backup = read(file);
  await db.query("begin");
  try {
    for (const t of backup.tables) {
      const { rows } = await db.query(`select exists (select 1 from ${quote(t.name)}) as used`);
      if (rows[0]!.used && t.rows.length > 0) throw new Error(`La table ${t.name} contient déjà des données : restaure dans une base neuve.`);
    }
    await db.query("set local session_replication_role = replica"); // ni déclencheurs ni ordre des tables
    for (const t of backup.tables) {
      const here = new Set(await columns(db, t.name));
      const cols = t.columns.filter((c) => here.has(c)).map(quote).join(", ");
      for (let i = 0; i < t.rows.length; i += BATCH) {
        await db.query(`insert into ${quote(t.name)} (${cols}) overriding system value select ${cols} from json_populate_recordset(null::${quote(t.name)}, $1::json)`,
          [`[${t.rows.slice(i, i + BATCH).join(",")}]`]);
      }
    }
    // Sans ça, le prochain ajout réutiliserait un numéro déjà pris.
    const { rows } = await db.query(`select n.nspname || '.' || c.relname as name, a.attname as col from pg_attribute a join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and a.attidentity <> ''`);
    for (const r of rows) {
      const [table, col] = [quote(String(r.name)), String(r.col)];
      await db.query(`select setval(pg_get_serial_sequence($1, $2), m) from (select max(${quote(col)}) as m from ${table}) x where m is not null`, [table, col]);
    }
    await db.query("commit");
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
  return backup;
}

const NAME = /^mymanga-\d{4}-\d{2}-\d{2}T\d{6}Z\.json\.gz$/;
export const fileName = (now: Date) => `mymanga-${now.toISOString().slice(0, 19).replaceAll(":", "")}Z.json.gz`;

/** Fichiers de plus de 30 jours à effacer, sans jamais toucher aux 3 plus récents ni aux autres fichiers du dossier. */
export function expired(files: string[], now: Date): string[] {
  const limit = fileName(new Date(now.getTime() - 30 * 86_400_000));
  return files.filter((f) => NAME.test(f)).sort().slice(0, -3).filter((f) => f < limit);
}
