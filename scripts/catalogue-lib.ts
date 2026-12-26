import { readCsv } from "../src/lib/csv";
import { importCatalogue, type Db } from "./import-lib";

export type ReadCatalogue = (file: "series.csv" | "isbn.csv") => Promise<string>;

/** Tout ou rien. Renvoie une phrase pour l'utilisateur. */
export async function loadCatalogue(db: Db, read: ReadCatalogue): Promise<string> {
  const series = readCsv(await read("series.csv"), ["Série", "Éditeur", "Tomes parus en français"]);
  const isbns = readCsv(await read("isbn.csv"), ["Série", "Éditeur", "Tome", "ISBN"]);
  await db.query("begin");
  try {
    const report = await importCatalogue(db, { series, isbns });
    await db.query("commit");
    return `Catalogue : ${report.series} éditions, ${report.volumes} nouveaux tomes et ${report.isbns} nouveaux ISBN.`;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
