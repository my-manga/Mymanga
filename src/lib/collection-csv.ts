import { readCsv, writeCsv } from "./csv";
import { formatRanges, parseRanges, type Range } from "./ranges";
import { slugify } from "./text";
import type { Shelf } from "./types";

const OWNED = "Tomes possédés";
export type Entry = { title: string; slug: string; edition: string; publisher: string; ranges: Range[] };

export function collectionToCsv(shelves: Shelf[]): string {
  return writeCsv([
    ["Série", "Éditeur", "Édition", OWNED, "Tomes manquants"],
    ...shelves.map((s) => {
      const skip = new Set([...s.owned, ...s.upcoming]);
      return [s.title, s.publisher, s.edition_name, formatRanges(s.owned, s.numbers), formatRanges(s.numbers.filter((n) => !skip.has(n)), s.numbers)];
    }),
  ]);
}

export function parseCollection(text: string): { entries: Entry[]; problems: string[] } {
  const entries: Entry[] = [];
  const problems: string[] = [];
  const rows = readCsv(text, ["Série", OWNED]);
  if (rows.length > 500) throw new Error("Le fichier dépasse 500 séries. Sépare-le en plusieurs.");
  for (const row of rows) {
    const title = row["Série"] ?? "";
    if (!title || !row[OWNED]) continue;
    const parsed = parseRanges(row[OWNED]);
    if (!parsed.ok) { problems.push(`${title} : ${parsed.error}`); continue; }
    entries.push({ title, slug: slugify(title), edition: row["Édition"] || "Simple", publisher: row["Éditeur"] ?? "", ranges: parsed.ranges });
  }
  return { entries, problems };
}

export type CatalogueEdition = { id: number; name: string; publisher: { name: string }; series: { slug: string } };

/** Une série ambiguë est signalée plutôt que devinée. */
export function matchEditions(entries: Entry[], catalogue: CatalogueEdition[]) {
  const items: { edition: number; from: number; to: number }[] = [];
  const problems: string[] = [];
  for (const e of entries) {
    let found = catalogue.filter((c) => c.series.slug === e.slug && slugify(c.name) === slugify(e.edition));
    if (found.length > 1 && e.publisher) found = found.filter((c) => slugify(c.publisher.name) === slugify(e.publisher));
    if (found.length === 1) items.push(...e.ranges.map((r) => ({ edition: found[0]!.id, ...r })));
    else problems.push(`${e.title} : ${found.length ? "plusieurs éditions possibles" : `édition ${e.edition} absente du catalogue`}.`);
  }
  return { items, problems };
}
