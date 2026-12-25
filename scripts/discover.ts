import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readCsv, writeCsv } from "../src/lib/csv";
import { slugify } from "../src/lib/text";
import { fetchRecords } from "./bnf-lib";
import { discover, type Discovery } from "./discover-lib";

/** Vérifie les titres de catalogue/candidats.csv à la BnF et écrit series.csv et isbn.csv, prêts pour `npm run import`. */
const OUT = "catalogue/series.csv";
const COLUMNS = ["Série", "Éditeur", "Tomes parus en français"];
const ISBN_OUT = "catalogue/isbn.csv";
const ISBN_COLUMNS = ["Série", "Éditeur", "Tome", "ISBN", "Année", "Prix France"];
const titles = readCsv(readFileSync("catalogue/candidats.csv", "utf8"), ["Série"]).map((r) => r["Série"]!).filter(Boolean);
const before = new Map((existsSync(OUT) ? readCsv(readFileSync(OUT, "utf8"), COLUMNS) : []).map((r) => [slugify(r["Série"]!), r]));

const results: { title: string; result: Discovery }[] = [];
const queue = [...titles];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let title = queue.shift(); title; title = queue.shift()) {
    try {
      results.push({ title, result: discover(title, await fetchRecords(title)) });
    } catch (e) {
      results.push({ title, result: { ok: false, reason: (e as Error).message } });
      process.exitCode = 1;
    }
    if (results.length % 25 === 0) console.log(`${results.length} sur ${titles.length}`);
  }
}));

const order = new Map(titles.map((t, i) => [t, i]));
results.sort((a, b) => order.get(a.title)! - order.get(b.title)!);
const seen = new Set<string>(); // deux graphies d'un titre mènent au même ensemble BnF
const rows = new Map(before);
const isbns = new Map<string, string[][]>();
if (existsSync(ISBN_OUT)) for (const r of readCsv(readFileSync(ISBN_OUT, "utf8"), ISBN_COLUMNS)) {
  const key = slugify(r["Série"]!);
  isbns.set(key, [...(isbns.get(key) ?? []), ISBN_COLUMNS.map((c) => r[c]!)]);
}
for (const { title, result } of results) {
  if (!result.ok || result.setIds.some((s) => seen.has(s))) continue;
  result.setIds.forEach((s) => seen.add(s));
  // Un total déjà connu ne recule jamais : la BnF peut être en retard sur une correction manuelle.
  const known = Number(before.get(slugify(title))?.["Tomes parus en français"] ?? 0);
  rows.set(slugify(title), { "Série": title, "Éditeur": result.publisher, "Tomes parus en français": String(Math.max(known, result.count)) });
  isbns.set(slugify(title), result.isbns.map((i) => [title, result.publisher, String(i.number), i.isbn, String(i.year ?? ""), String(i.price ?? "")]));
}
writeFileSync(OUT, writeCsv([COLUMNS, ...[...rows.entries()].sort(([a], [b]) => a.localeCompare(b, "fr")).map(([, r]) => COLUMNS.map((c) => r[c]!))]));
writeFileSync(ISBN_OUT, writeCsv([ISBN_COLUMNS, ...[...isbns.entries()].sort(([a], [b]) => a.localeCompare(b, "fr")).flatMap(([, r]) => r)]));

console.table(results.flatMap(({ title, result }) => (result.ok ? [] : [{ Refusée: title, Raison: result.reason }])));
console.log(`${rows.size} séries et ${[...rows.values()].reduce((n, r) => n + Number(r["Tomes parus en français"]), 0)} tomes dans ${OUT}.`);
