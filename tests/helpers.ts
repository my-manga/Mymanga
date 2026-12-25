import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

export const ALICE = "00000000-0000-0000-0000-00000000000a";
export const BOB = "00000000-0000-0000-0000-00000000000b";

/** Vraies migrations sur Postgres en mémoire; seul le schéma auth de Supabase est simulé. */
export async function testDb() {
  const db = new PGlite();
  await db.exec(readFileSync("tests/auth.sql", "utf8"));
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  const as = async (role: "anon" | "authenticated" | "postgres", uid = "") => {
    await db.exec(`reset role; select set_config('app.uid', '${uid}', false); ${role === "postgres" ? "" : `set role ${role};`}`);
  };
  return { db, as };
}
