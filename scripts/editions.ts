import { readFileSync } from "node:fs";
import { readCsv } from "../src/lib/csv";
import { applyEditions, load, save } from "./editions-lib";

/** Applique catalogue/editions.csv sans refaire toute la recherche de `npm run discover`. */
const { rows, isbns } = load();
await applyEditions(rows, isbns, readCsv(readFileSync("catalogue/editions.csv", "utf8"), ["Série", "Éditeur", "Tomes"]));
save(rows, isbns);
console.log(`${rows.size} éditions, ${[...isbns.values()].flat().length} ISBN.`);
