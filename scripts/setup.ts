import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { loadCatalogue } from "./catalogue-lib";
import { connect } from "./db";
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

  if (!values.tables) console.log(await loadCatalogue(db, async (file) => readFileSync(`catalogue/${file}`, "utf8")));
} finally {
  await db.end();
}

if (!values.tables && process.platform === "win32") {
  execFileSync("cmd.exe", ["/c", "npm run -s backup"], { stdio: "inherit" });
  const cwd = process.cwd().replaceAll("'", "''");
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
    $ErrorActionPreference = 'Stop'
    $a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c (npm run backup && npm run catalogue) > sauvegarde.log 2>&1' -WorkingDirectory '${cwd}'
    $t = New-ScheduledTaskTrigger -Daily -At '20:00'
    $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName '${TASK}' -Action $a -Trigger $t -Settings $s -Force | Out-Null`], { stdio: "inherit" });
  console.log("Sauvegarde et mise à jour du catalogue : chaque soir à 20 h, ou dès que l'ordinateur se rallume.");
}
console.log("\nTout est prêt.");
