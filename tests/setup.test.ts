import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { loadCatalogue } from "../scripts/catalogue-lib";
import { importVersions } from "../scripts/versions-lib";
import { importCatalogue } from "../scripts/import-lib";
import { checkDatabaseUrl, migrate, setEnv } from "../scripts/migrate-lib";
import { readCsv } from "../src/lib/csv";
import { loginSite, siteUrl } from "../src/lib/site";
import { testDb } from "./helpers";

it("prépare une base neuve avec le vrai catalogue, et se relance sans rien doubler", async () => {
  const db = new PGlite();
  await db.exec(readFileSync("tests/auth.sql", "utf8"));
  const files = readdirSync("supabase/migrations").map((file) => ({ file, sql: readFileSync(`supabase/migrations/${file}`, "utf8") }));
  expect(await migrate(db, (s) => db.exec(s), files)).toHaveLength(files.length);
  await db.exec("update supabase_migrations.schema_migrations set version = '1' || version"); // comme par le tableau de bord
  expect(await migrate(db, (s) => db.exec(s), files)).toEqual([]);

  const csv = (f: string) => readCsv(readFileSync(`catalogue/${f}.csv`, "utf8"), ["Série", "Éditeur"]);
  const first = await importCatalogue(db, { series: csv("series"), isbns: csv("isbn") });
  expect(first.warnings).toEqual([]);
  expect(first.series).toBeGreaterThan(200);
  expect(first.isbns).toBe(csv("isbn").length);
  expect(await importCatalogue(db, { series: csv("series"), isbns: csv("isbn") })).toMatchObject({ volumes: 0, isbns: 0, warnings: [] });
  // Trois collectors annoncés visent des tomes que le robot ajoute après coup.
  expect(await importVersions(db, csv("versions"))).toBeGreaterThanOrEqual(csv("versions").length - 3);
  expect(await importVersions(db, csv("versions"))).toBe(0);
}, 60_000);

it("ne charge pas un catalogue à moitié", async () => {
  const { db } = await testDb();
  const versions = "Série,Éditeur,Tome,Version,Genre,ISBN\nBleach,Glénat,2,Édition collector,Collector,9782344025390\n";
  const series = "Série,Éditeur,Tomes parus en français\nBleach,Glénat,3\n";
  await expect(loadCatalogue(db, async (f) => (f === "series.csv" ? series : "erreur\nx"))).rejects.toThrow(/absente/);
  await expect(loadCatalogue(db, async (f) => (f === "series.csv" ? series.replace("3", "3\nA,,") : f === "versions.csv" ? versions : "Série,Éditeur,Tome,ISBN,Année\nBleach,Glénat,1,9782811693558,99999999999\n"))).rejects.toThrow();
  expect((await db.query("select count(*)::int as n from volume")).rows).toEqual([{ n: 0 }]);
  const read = async (f: string) => (f === "series.csv" ? series : f === "versions.csv" ? versions : "Série,Éditeur,Tome,ISBN\nBleach,Glénat,1,9782811693558\n");
  expect(await loadCatalogue(db, read)).toContain("3 nouveaux tomes, 1 nouveaux ISBN et 1 nouvelles versions");
  expect(await loadCatalogue(db, read)).toContain("0 nouveaux tomes, 0 nouveaux ISBN et 0 nouvelles versions");
});

it("défait une migration qui échoue", async () => {
  const db = new PGlite();
  const bad = [{ file: "1_ok.sql", sql: "create table a ()" }, { file: "2_non.sql", sql: "create table b (); select 1/0" }];
  await expect(migrate(db, (s) => db.exec(s), bad)).rejects.toThrow("2_non.sql");
  expect((await db.query("select to_regclass('a') is not null as a, to_regclass('b') is not null as b")).rows).toEqual([{ a: true, b: false }]);
});

it("explique ce qui cloche dans l'adresse de la base", () => {
  const url = (host: string, pw = "secret") => `postgresql://postgres.abc:${pw}@${host}/postgres`;
  expect(checkDatabaseUrl(url("aws-0-ca-central-1.pooler.supabase.com:5432"))).toBeNull();
  expect(checkDatabaseUrl(url("aws-0-ca-central-1.pooler.supabase.com:5432", "[YOUR-PASSWORD]"))).toMatch(/Remplace/);
  expect(checkDatabaseUrl(url("aws-0-ca-central-1.pooler.supabase.com:6543"))).toMatch(/Session/);
  expect(checkDatabaseUrl(url("db.abc.supabase.co:5432"))).toMatch(/Session/);
  expect(checkDatabaseUrl("https://supabase.com")).toMatch(/postgresql/);
});

it("range l'adresse sans toucher au reste du fichier", () => {
  expect(setEnv("", "A", "1")).toBe("A=1\n");
  expect(setEnv("B=2\n", "A", "1")).toBe("B=2\nA=1\n");
  expect(setEnv("A=\r\nB=2\r\n", "A", "1")).toBe("A=1\nB=2\n");
});

it("trouve l'adresse du site sur Vercel", () => {
  expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "mymanga.vercel.app" })).toBe("https://mymanga.vercel.app");
  expect(siteUrl({ SITE_URL: "https://mymanga.ca/", VERCEL_PROJECT_PRODUCTION_URL: "x" })).toBe("https://mymanga.ca");
  expect(siteUrl({})).toBeNull();
  const env = { SITE_URL: "https://mymanga.ca" };
  expect(loginSite("mymanga.ca", env)).toBe("https://mymanga.ca");
  expect(loginSite("mymanga-qc.vercel.app", env)).toBe("https://mymanga-qc.vercel.app");
  expect(loginSite("pirate.example", env)).toBe("https://mymanga.ca");
  expect(loginSite(null, env)).toBe("https://mymanga.ca");
  expect(loginSite("mymanga-qc.vercel.app", {})).toBeNull();
});
