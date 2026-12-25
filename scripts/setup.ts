import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { readCsv } from "../src/lib/csv";
import { connect } from "./db";
import { importCatalogue } from "./import-lib";
import { checkDatabaseUrl, migrate, setEnv } from "./migrate-lib";

/** Prépare une base Supabase neuve, puis la sauvegarde automatique. Relançable sans risque. */
const { values } = parseArgs({ options: { tables: { type: "boolean" } } });
const ENV = ".env.local";
const TASK = "MyManga sauvegarde";

if (existsSync(ENV)) process.loadEnvFile(ENV);
if (!process.env.DATABASE_URL) {
  console.log("\nDans Supabase : bouton « Connect » en haut, puis « Session pooler ». Copie l'adresse,\net remplace [YOUR-PASSWORD] par le mot de passe de la base. Elle reste sur cet ordinateur.\n");
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  for (;;) {
    const url = (await ask.question("Adresse de la base : ")).trim();
    const problem = checkDatabaseUrl(url);
    if (!problem) { process.env.DATABASE_URL = url; break; }
    console.log(`${problem}\n`);
  }
  ask.close();
}

const db = await connect();
try {
  // Gardée seulement si la connexion a réussi.
  writeFileSync(ENV, setEnv(existsSync(ENV) ? readFileSync(ENV, "utf8") : "", "DATABASE_URL", process.env.DATABASE_URL!), { mode: 0o600 });
  const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql"));
  const done = await migrate(db, (sql) => db.query(sql), files.map((file) => ({ file, sql: readFileSync(`supabase/migrations/${file}`, "utf8") })));
  console.log(done.length ? `Tables : ${done.length} migrations appliquées.` : "Tables : déjà à jour.");

  if (!values.tables) {
    await db.query("begin");
    const report = await importCatalogue(db, {
      series: readCsv(readFileSync("catalogue/series.csv", "utf8"), ["Série", "Éditeur", "Tomes parus en français"]),
      isbns: readCsv(readFileSync("catalogue/isbn.csv", "utf8"), ["Série", "Éditeur", "Tome", "ISBN"]),
    });
    await db.query("commit");
    console.log(`Catalogue : ${report.series} séries, ${report.volumes} nouveaux tomes et ${report.isbns} nouveaux ISBN.`);
  }
} finally {
  await db.end();
}

if (!values.tables && process.platform === "win32") {
  execFileSync("cmd.exe", ["/c", "npm run -s backup"], { stdio: "inherit" });
  const cwd = process.cwd().replaceAll("'", "''");
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
    $ErrorActionPreference = 'Stop'
    $a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c npm run backup > sauvegarde.log 2>&1' -WorkingDirectory '${cwd}'
    $t = New-ScheduledTaskTrigger -Daily -At '20:00'
    $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName '${TASK}' -Action $a -Trigger $t -Settings $s -Force | Out-Null`], { stdio: "inherit" });
  console.log("Sauvegarde automatique : chaque soir à 20 h, ou dès que l'ordinateur se rallume.");
}
console.log("\nTout est prêt.");
