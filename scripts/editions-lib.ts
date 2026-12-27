import { readFileSync, writeFileSync } from "node:fs";
import { readCsv, writeCsv, type Row } from "../src/lib/csv";
import { toIsbn13 } from "../src/lib/isbn";
import { slugify } from "../src/lib/text";
import { fetchByIsbn, fetchRecords, type BnfRecord } from "./bnf-lib";

const OUT = "catalogue/series.csv";
const COLUMNS = ["Série", "Éditeur", "Édition", "Tomes parus en français"];
const ISBN_OUT = "catalogue/isbn.csv";
const ISBN_COLUMNS = ["Série", "Éditeur", "Édition", "Tome", "ISBN", "Année", "Prix France", "Entrée BnF"];
/** Avant, la date d'entrée ne dit rien d'une nouveauté et alourdit le fichier. */
const LISTED_SINCE = "2025";
type Rows = Map<string, Row>;
type Isbns = Map<string, Row[]>;

export const keyOf = (r: { [k: string]: string | undefined }) => [slugify(r["Série"]!), r["Éditeur"], r["Édition"] || "Simple"].join("|");
export const listedOf = (r: { year: number | null; listed: string | null }) => (r.listed && String(r.year ?? "") >= LISTED_SINCE ? r.listed : "");

export function load(): { rows: Rows; isbns: Isbns } {
  const read = (file: string) => readCsv(readFileSync(file, "utf8"), ["Série", "Éditeur"]);
  return { rows: new Map(read(OUT).map((r) => [keyOf(r), r])), isbns: Map.groupBy(read(ISBN_OUT), keyOf) };
}

export function save(rows: Rows, isbns: Isbns) {
  const sorted = <T>(m: Map<string, T>) => [...m].sort(([a], [b]) => a.localeCompare(b, "fr")).map(([, v]) => v);
  const write = (file: string, columns: string[], data: Row[]) => writeFileSync(file, writeCsv([columns, ...data.map((r) => columns.map((c) => r[c] ?? ""))]));
  write(OUT, COLUMNS, sorted(rows));
  write(ISBN_OUT, ISBN_COLUMNS, sorted(isbns).flat());
}

/** « 4:9782… 5:9782… » -> numéro et ISBN. Une faute de frappe arrête tout. */
export function parsePicks(raw: string): Map<number, string> {
  return new Map(raw.split(/\s+/).filter(Boolean).map((p) => {
    const [n, code] = p.split(":");
    const isbn = toIsbn13(code ?? "");
    if (!/^\d+$/.test(n!) || !isbn) throw new Error(`ISBN illisible : « ${p} ».`);
    return [Number(n), isbn] as const;
  }));
}

/**
 * Éditions choisies à la main (catalogue/editions.csv), quand la BnF les range mal.
 * Avec des ensembles, l'édition est refaite; sans ensemble, les ISBN donnés complètent l'existante.
 */
export function buildEdition(row: Row, set: BnfRecord[], picked: BnfRecord[], existing: Row[]): Row[] {
  const base = { "Série": row["Série"]!, "Éditeur": row["Éditeur"]!, "Édition": row["Édition"] ?? "" };
  const line = (number: number, isbn: string, r?: BnfRecord) => ({ ...base, Tome: String(number), ISBN: isbn, "Année": String(r?.year ?? ""), "Prix France": String(r?.price ?? ""), "Entrée BnF": r ? listedOf(r) : "" });
  const picks = parsePicks(row["ISBN"] ?? "");
  const lines = row["Ensembles BnF"]
    ? set.filter((r) => r.number).flatMap((r) => r.isbns.map((i) => line(r.number!, i, r)))
    : existing.map((r) => ({ ...r }));
  const chosen = new Set(picks.values());
  const kept = lines.filter((l) => !picks.has(Number(l.Tome)) && !chosen.has(l.ISBN!));
  // La notice la plus complète d'abord : une annonce est parfois sans prix.
  const best = (isbn: string) => picked.filter((r) => r.isbns.includes(isbn)).sort((a, b) => Number(b.price !== null) - Number(a.price !== null))[0];
  const all = [...kept, ...[...picks].map(([n, isbn]) => line(n, isbn, best(isbn)))];
  return [...new Map(all.map((l) => [l.ISBN, l])).values()].filter((l) => Number(l.Tome) <= Number(row["Tomes"]))
    .sort((a, b) => Number(a.Tome) - Number(b.Tome) || a.ISBN!.localeCompare(b.ISBN!));
}

export async function applyEditions(rows: Rows, isbns: Isbns, wanted: Row[]) {
  const titles = [...new Set(wanted.filter((w) => w["Ensembles BnF"]).map((w) => w["Titre BnF"]!))];
  const codes = [...new Set(wanted.flatMap((w) => [...parsePicks(w["ISBN"] ?? "").values()]))];
  const jobs = [...titles.map((t) => () => fetchRecords(t)), ...Array.from({ length: Math.ceil(codes.length / 15) }, (_, i) => () => fetchByIsbn(codes.slice(i * 15, i * 15 + 15)))];
  const records: BnfRecord[] = [];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) records.push(...(await j())); }));

  for (const w of wanted) {
    const key = keyOf(w);
    const sets = new Set((w["Ensembles BnF"] ?? "").split(" ").filter(Boolean));
    const lines = buildEdition(w, records.filter((r) => r.setId && sets.has(r.setId)), records, isbns.get(key) ?? []);
    rows.set(key, { "Série": w["Série"]!, "Éditeur": w["Éditeur"]!, "Édition": w["Édition"] ?? "", "Tomes parus en français": String(Math.max(Number(w["Tomes"]), Number(rows.get(key)?.["Tomes parus en français"] ?? 0))) });
    isbns.set(key, lines);
    const mine = new Set(lines.map((l) => l.ISBN));
    for (const [other, ls] of isbns) if (other !== key && ls.some((l) => mine.has(l.ISBN))) {
      console.log(`${other} : ISBN déplacés vers ${key}.`);
      isbns.set(other, ls.filter((l) => !mine.has(l.ISBN)));
    }
    const missing = Array.from({ length: Number(w["Tomes"]) }, (_, i) => i + 1).filter((n) => !lines.some((l) => Number(l.Tome) === n));
    const unknown = lines.filter((l) => !l["Année"]).map((l) => l.ISBN);
    if (missing.length || unknown.length) console.log(`${key} : ${missing.length ? `sans ISBN ${missing.join(", ")}. ` : ""}${unknown.length ? `inconnus de la BnF ${unknown.join(", ")}.` : ""}`);
  }
}
