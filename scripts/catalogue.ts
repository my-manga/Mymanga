import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadCatalogue, type ReadCatalogue } from "./catalogue-lib";
import { connect } from "./db";

/** Ajoute à la base les séries, tomes et ISBN publiés sur GitHub. N'efface et ne remplace rien. */
const MAIN = "https://raw.githubusercontent.com/my-manga/Mymanga/main/catalogue/";
const { values } = parseArgs({ options: { local: { type: "boolean" } } });

const read: ReadCatalogue = async (file) => {
  if (values.local) return readFileSync(`catalogue/${file}`, "utf8");
  const res = await fetch(MAIN + file, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Catalogue introuvable sur GitHub (${res.status}).`);
  return res.text();
};

const db = await connect();
try {
  console.log(await loadCatalogue(db, read));
  const { rows } = await db.query("select min(title) as title, count(*)::int as n from series_request group by lower(title) order by n desc, title limit 30");
  if (rows.length) console.log(`Séries demandées : ${rows.map((r) => (r.n > 1 ? `${r.title} (${r.n})` : r.title)).join(", ")}.`);
} finally {
  await db.end();
}
