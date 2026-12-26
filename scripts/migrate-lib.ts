import type { Db } from "./backup-lib";

export type Migration = { file: string; sql: string };

/** Applique les migrations manquantes et les note dans la même table que l'outil de Supabase. */
export async function migrate(db: Db, exec: (sql: string) => Promise<unknown>, migrations: Migration[]): Promise<string[]> {
  await exec(`create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);`);
  const { rows } = await db.query("select version, name from supabase_migrations.schema_migrations");
  const done: string[] = [];
  for (const { file, sql } of migrations.toSorted((a, b) => a.file.localeCompare(b.file))) {
    const [, version, name] = /^(\d+)_(.+)\.sql$/.exec(file)!;
    // Appliquée depuis le tableau de bord, une migration garde son nom, mais pas son numéro.
    if (rows.some((r) => r.version === version || r.name === name)) continue;
    await exec("begin");
    try {
      await exec(sql);
      await db.query("insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)", [version, name, [sql]]);
      await exec("commit");
    } catch (e) {
      await exec("rollback");
      throw new Error(`Migration ${file} : ${(e as Error).message}`);
    }
    done.push(file);
  }
  return done;
}

/** Remplace ou ajoute une ligne sans toucher au reste du fichier. */
export function setEnv(text: string, key: string, value: string): string {
  const line = `${key}=${value}`;
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (at >= 0) lines[at] = line; else lines.splice(lines.at(-1) === "" ? -1 : lines.length, 0, line);
  return lines.join("\n").replace(/\n*$/, "\n");
}

/** null si l'adresse est bonne, sinon quoi corriger. */
export function checkDatabaseUrl(raw: string): string | null {
  if (!URL.canParse(raw) || !/^postgres(ql)?:$/.test(new URL(raw).protocol)) return "L'adresse doit commencer par postgresql://";
  const url = new URL(raw);
  if (/YOUR-PASSWORD/i.test(raw)) return "Remplace [YOUR-PASSWORD] par le mot de passe de la base.";
  if (!url.password) return "Il manque le mot de passe de la base dans l'adresse.";
  if (/^db\..+\.supabase\.co$/.test(url.hostname)) return "C'est l'adresse directe, qui ne marche pas sur la plupart des connexions Internet. Prends celle de « Session pooler ».";
  if (url.hostname.endsWith(".pooler.supabase.com") && url.port === "6543") return "C'est l'adresse « Transaction pooler ». Prends celle de « Session pooler ».";
  return null;
}
