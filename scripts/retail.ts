import { readFileSync } from "node:fs";
import { connect } from "./db";
import { parseRetail, saveRetail } from "./retail-lib";

/** Dates et prix du Québec, à partir du fichier remis par leslibraires.ca. */
const file = process.argv[2];
if (!file) {
  console.error("Usage : npm run librairie -- import/fichier.csv");
  process.exit(1);
}
const { items, skipped } = parseRetail(readFileSync(file, "utf8"));
const db = await connect();
try {
  const { dates, prix, inconnus } = await saveRetail(db, items);
  console.log(`${dates} dates et ${prix} prix enregistrés. ${inconnus} ISBN absents du catalogue, ${skipped} lignes illisibles.`);
} finally {
  await db.end();
}
