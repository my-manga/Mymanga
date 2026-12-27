import { searchKey } from "../src/lib/text";

/** Séries terminées selon Wikidata (données CC0) : le titre, la date de fin et le nombre de tomes. */
export type Ongoing = { id: number; title: string; top: number };
type Row = Record<"fr" | "volumes", { value: string }>;

// Q21198342 série manga, Q8274 manga, Q747381 light novel, Q74262765 manhwa.
const QUERY = `SELECT DISTINCT ?fr ?volumes WHERE {
  VALUES ?type { wd:Q21198342 wd:Q8274 wd:Q747381 wd:Q74262765 }
  ?s wdt:P31 ?type; wdt:P582 ?end; wdt:P2635 ?volumes; rdfs:label ?fr.
  FILTER(lang(?fr) = "fr" && ?end < NOW()) }`;
const key = (title: string) => searchKey(title).replace(/ /g, "");

/** Terminée seulement si le catalogue a exactement le nombre final de tomes : une série finie au Japon continue souvent de paraître ici. */
export function endedEditions(editions: Ongoing[], rows: Row[]): number[] {
  const totals = new Set(rows.map((r) => `${key(r.fr.value)}|${Number(r.volumes.value)}`));
  return editions.filter((e) => totals.has(`${key(e.title)}|${e.top}`)).map((e) => e.id);
}

export async function findEndings(editions: Ongoing[]): Promise<number[]> {
  if (!editions.length) return [];
  const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(QUERY)}`, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(50_000) });
  if (!res.ok) throw new Error(`Wikidata : ${res.status}`);
  return endedEditions(editions, (await res.json() as { results: { bindings: Row[] } }).results.bindings);
}
