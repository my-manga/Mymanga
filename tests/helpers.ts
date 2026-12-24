import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

export const ALICE = "00000000-0000-0000-0000-00000000000a";
export const BOB = "00000000-0000-0000-0000-00000000000b";

/** Vraies migrations sur Postgres en mémoire; seul le schéma auth de Supabase est simulé. */
export async function testDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    insert into auth.users values ('${ALICE}', 'alice@example.com'), ('${BOB}', 'bob@example.com');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    -- Comme Supabase : tout est ouvert par défaut, les migrations doivent refermer.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  const as = async (role: "anon" | "authenticated" | "postgres", uid = "") => {
    await db.exec(`reset role; select set_config('app.uid', '${uid}', false); ${role === "postgres" ? "" : `set role ${role};`}`);
  };
  return { db, as };
}
