import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { connect } from "./db";
import { dump, expired, fileName, read, restore, summary } from "./backup-lib";

const [command, file] = process.argv.slice(2);
if (command && (command !== "restore" || !file)) {
  console.error("Usage : npm run backup\n        npm run backup -- restore chemin/du/fichier.json.gz");
  process.exit(1);
}

const db = await connect();
try {
  if (command === "restore") {
    console.table(summary(await restore(db, readFileSync(file!))));
    console.log("Restauration terminée.");
  } else {
    const dir = process.env.BACKUP_DIR || join(homedir(), "MyManga-sauvegardes");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const now = new Date();
    const target = join(dir, fileName(now));
    writeFileSync(`${target}.tmp`, await dump(db), { mode: 0o600 });
    // Relu avant de compter comme une sauvegarde : un fichier incomplet ne doit pas en chasser un bon.
    const counts = summary(read(readFileSync(`${target}.tmp`)));
    if (!counts["public.volume"]) throw new Error("La base ne contient aucun tome : sauvegarde annulée, vérifie DATABASE_URL.");
    renameSync(`${target}.tmp`, target);
    expired(readdirSync(dir), now).forEach((f) => rmSync(join(dir, f)));
    console.table(counts);
    console.log(`Sauvegarde : ${target}`);
  }
} finally {
  await db.end();
}
