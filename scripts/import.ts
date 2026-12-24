import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import pg from "pg";
import { readCsv } from "../src/lib/csv";
import { importCatalogue } from "./import-lib";

const { values } = parseArgs({ options: {
  series: { type: "string" }, tomes: { type: "string" }, user: { type: "string" }, "dry-run": { type: "boolean" },
} });
if (!values.series) {
  console.error("Usage : npm run import -- --series import/series.csv [--tomes import/tomes.csv] [--user courriel] [--dry-run]");
  process.exit(1);
}
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL absente de .env.local.");

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("begin");
  const report = await importCatalogue(db, {
    series: readCsv(readFileSync(values.series, "utf8"), ["Série", "Éditeur", "Tomes parus en français"]),
    volumes: values.tomes ? readCsv(readFileSync(values.tomes, "utf8"), ["Série", "Éditeur", "Tome"]) : undefined,
    userEmail: values.user,
  });
  await db.query(values["dry-run"] ? "rollback" : "commit");
  const { warnings, ...counts } = report;
  console.table(counts);
  warnings.forEach((w) => console.warn(`À vérifier : ${w}`));
  if (values["dry-run"]) console.log("Essai seulement : rien n'a été enregistré.");
} catch (e) {
  await db.query("rollback");
  throw e;
} finally {
  await db.end();
}
