import { existsSync, readFileSync } from "node:fs";
import pg from "pg";

/** Connexion chiffrée dès que la base n'est pas sur cet ordinateur. DATABASE_CA (certificat de Supabase) vérifie aussi l'identité du serveur. */
export async function connect(): Promise<pg.Client> {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL absente de .env.local.");
  const url = new URL(process.env.DATABASE_URL);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  url.searchParams.delete("sslmode");
  const ca = process.env.DATABASE_CA;
  const db = new pg.Client({ connectionString: url.href, ssl: local ? false : ca ? { ca: readFileSync(ca, "utf8") } : { rejectUnauthorized: false } });
  await db.connect();
  return db;
}
