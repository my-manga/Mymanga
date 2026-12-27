import { readCsv } from "../src/lib/csv";
import { importCatalogue, type Db } from "./import-lib";
import { importVersions } from "./versions-lib";

export type ReadCatalogue = (file: "series.csv" | "isbn.csv" | "versions.csv") => Promise<string>;

/** Tout ou rien. Renvoie une phrase pour l'utilisateur. */
export async function loadCatalogue(db: Db, read: ReadCatalogue): Promise<string> {
  const series = readCsv(await read("series.csv"), ["Série", "Éditeur", "Tomes parus en français"]);
  const isbns = readCsv(await read("isbn.csv"), ["Série", "Éditeur", "Tome", "ISBN"]);
  const versions = readCsv(await read("versions.csv"), ["Série", "Éditeur", "Tome", "Version", "Genre"]);
  await db.query("begin");
  try {
    const report = await importCatalogue(db, { series, isbns });
    const added = await importVersions(db, versions);
    await db.query("commit");
    return `Catalogue : ${report.series} éditions, ${report.volumes} nouveaux tomes, ${report.isbns} nouveaux ISBN et ${added} nouvelles versions.`;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
