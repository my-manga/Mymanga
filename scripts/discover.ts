import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readCsv, writeCsv } from "../src/lib/csv";
import { slugify } from "../src/lib/text";
import { fetchRecords } from "./bnf-lib";
import { discover, discoverEditions, type Edition } from "./discover-lib";

/** Vérifie les titres de catalogue/candidats.csv à la BnF et écrit series.csv et isbn.csv, prêts pour `npm run import`. */
const OUT = "catalogue/series.csv";
const COLUMNS = ["Série", "Éditeur", "Édition", "Tomes parus en français"];
const ISBN_OUT = "catalogue/isbn.csv";
const ISBN_COLUMNS = ["Série", "Éditeur", "Édition", "Tome", "ISBN", "Année", "Prix France"];
/** Écartées après relecture : autre œuvre du même titre, roman, livre d'illustrations ou édition dont la BnF n'a qu'une partie. */
const WRONG = new Set([
  "astro-boy|Panini Manga|de 2005, 18 cm", "black-butler|Kana|de 2022, 27 cm", "black-cat|Panini Manga|de 2020, 27 cm",
  "chobits|Pika|de 2011, 21 cm", "death-note|Kana|de 2010, 22 cm", "fairy-tail|Nobi nobi !|de 2019, 18 cm", "goblin-slayer|Kurokawa|de 2018, 21 cm",
  "hokuto-no-ken|Crunchyroll Éditions (ex-Kazé)|de 2024, 19 cm", "naruto|Kana|de 2012, 26 cm", "saint-seiya|Kana|de 2024, 18 cm",
]);

const load = (file: string) => (existsSync(file) ? readCsv(readFileSync(file, "utf8"), ["Série", "Éditeur"]) : []);
const keyOf = (r: { [k: string]: string | undefined }) => [slugify(r["Série"]!), r["Éditeur"], r["Édition"] || "Simple"].join("|");
const titles = readCsv(readFileSync("catalogue/candidats.csv", "utf8"), ["Série"]).map((r) => r["Série"]!).filter(Boolean);
const rows = new Map(load(OUT).map((r) => [keyOf(r), r]));
const isbns = Map.groupBy(load(ISBN_OUT), keyOf);
const editionOf = new Map([...isbns].flatMap(([, rs]) => rs.map((r) => [r["ISBN"]!, r["Édition"] || "Simple"] as const)));

const results: { title: string; editions: Edition[]; reason?: string }[] = [];
const queue = [...titles];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let title = queue.shift(); title; title = queue.shift()) {
    try {
      const records = await fetchRecords(title);
      const editions = discoverEditions(title, records);
      const main = discover(title, records);
      results.push({ title, editions, reason: main.ok ? undefined : main.reason });
    } catch (e) {
      results.push({ title, editions: [], reason: (e as Error).message });
      process.exitCode = 1;
    }
    if (results.length % 25 === 0) console.log(`${results.length} sur ${titles.length}`);
  }
}));

const order = new Map(titles.map((t, i) => [t, i]));
results.sort((a, b) => order.get(a.title)! - order.get(b.title)!);
const seen = new Set<string>(); // deux graphies d'un titre mènent au même ensemble BnF
for (const { title, editions } of results) for (const e of editions) {
  if (WRONG.has(`${slugify(title)}|${e.publisher}|${e.name}`) || e.setIds.some((s) => seen.has(s))) continue;
  e.setIds.forEach((s) => seen.add(s));
  // Une édition déjà publiée garde son nom, même si la BnF ajoute une notice plus ancienne.
  const name = e.isbns.map((i) => editionOf.get(i.isbn)).find(Boolean) ?? e.name;
  const row = { "Série": title, "Éditeur": e.publisher, "Édition": name === "Simple" ? "" : name };
  const key = keyOf(row);
  // Un total déjà connu ne recule jamais : la BnF peut être en retard sur une correction manuelle.
  const known = Number(rows.get(key)?.["Tomes parus en français"] ?? 0);
  rows.set(key, { ...row, "Tomes parus en français": String(Math.max(known, e.count)) });
  isbns.set(key, e.isbns.map((i) => ({ ...row, Tome: String(i.number), ISBN: i.isbn, "Année": String(i.year ?? ""), "Prix France": String(i.price ?? "") })));
}
const sorted = <T>(m: Map<string, T>) => [...m].sort(([a], [b]) => a.localeCompare(b, "fr")).map(([, v]) => v);
const write = (file: string, columns: string[], data: { [k: string]: string | undefined }[]) => writeFileSync(file, writeCsv([columns, ...data.map((r) => columns.map((c) => r[c] ?? ""))]));
write(OUT, COLUMNS, sorted(rows));
write(ISBN_OUT, ISBN_COLUMNS, sorted(isbns).flat());

console.table(results.flatMap(({ title, editions, reason }) => (editions.length ? [] : [{ Refusée: title, Raison: reason }])));
console.log(`${new Set([...rows.values()].map((r) => slugify(r["Série"]!))).size} séries, ${rows.size} éditions et ${[...rows.values()].reduce((n, r) => n + Number(r["Tomes parus en français"]), 0)} tomes dans ${OUT}.`);
