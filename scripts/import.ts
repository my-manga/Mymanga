import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readCsv } from "../src/lib/csv";
import { connect } from "./db";
import { importCatalogue } from "./import-lib";

const { values } = parseArgs({ options: {
  series: { type: "string" }, tomes: { type: "string" }, isbn: { type: "string" }, user: { type: "string" }, "dry-run": { type: "boolean" },
} });
if (!values.series) {
  console.error("Usage : npm run import -- --series import/series.csv [--tomes import/tomes.csv] [--isbn catalogue/isbn.csv] [--user courriel] [--dry-run]");
  process.exit(1);
}

const db = await connect();
try {
  await db.query("begin");
  const report = await importCatalogue(db, {
    series: readCsv(readFileSync(values.series, "utf8"), ["Série", "Éditeur", "Tomes parus en français"]),
    volumes: values.tomes ? readCsv(readFileSync(values.tomes, "utf8"), ["Série", "Éditeur", "Tome"]) : undefined,
    isbns: values.isbn ? readCsv(readFileSync(values.isbn, "utf8"), ["Série", "Éditeur", "Tome", "ISBN"]) : undefined,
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
