import { readCsv, writeCsv } from "./csv";
import { formatRanges, parseRanges, type Range } from "./ranges";
import { slugify } from "./text";
import type { Shelf } from "./types";

const OWNED = "Tomes possédés";
export type Entry = { title: string; slug: string; edition: string; publisher: string; ranges: Range[] };

export type Special = { edition_id: number; number: number | null; name: string };

/** Envie, prêt ou note, d'une série suivie ou non. */
export type Extra = { kind: "wish" | "loan" | "rating"; text: string; number: number | null; label: string | null; edition: { id: number; name: string; publisher: { name: string }; series: { title: string } } };

// Un texte écrit par quelqu'un ne doit pas devenir une formule dans Excel.
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

export function collectionToCsv(shelves: Shelf[], specials: Special[] = [], extras: Extra[] = []): string {
  const followed = new Set(shelves.map((s) => s.edition_id));
  const others = [...new Map(extras.filter((x) => !followed.has(x.edition.id)).map((x) => [x.edition.id, x.edition])).values()];
  const extra = (id: number) => (["wish", "loan", "rating"] as const).map((kind) => safe(extras.filter((x) => x.kind === kind && x.edition.id === id)
    .toSorted((a, b) => (a.number ?? 1e6) - (b.number ?? 1e6)).map((x) => `${x.number ?? x.label ?? "HS"}${x.text && ` (${x.text})`}`).join(", ")));
  return writeCsv([
    ["Série", "Éditeur", "Édition", OWNED, "Tomes manquants", "Tomes lus", "Versions spéciales", "Envies", "Prêts", "Notes"],
    ...shelves.map((s) => {
      const skip = new Set([...s.owned, ...s.upcoming]);
      return [s.title, s.publisher, s.edition_name, formatRanges(s.owned, s.numbers), formatRanges(s.numbers.filter((n) => !skip.has(n)), s.numbers), formatRanges(s.read, s.numbers),
        specials.filter((x) => x.edition_id === s.edition_id).map((x) => `${x.number ?? "HS"} (${x.name})`).join(", "), ...extra(s.edition_id)];
    }),
    ...others.map((e) => [e.series.title, e.publisher.name, e.name, "", "", "", "", ...extra(e.id)]),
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
    entries.push({ title, slug: slugify(title), edition: (row["Édition"] || "Simple").replace(/^(de \d{4}), \d+ cm$/, "$1") /* anciens exports */, publisher: row["Éditeur"] ?? "", ranges: parsed.ranges });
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
    // Série au catalogue sans édition courante, comme GTO : on prend la seule édition offerte, sinon on les nomme.
    if (!found.length && e.edition === "Simple") found = catalogue.filter((c) => c.series.slug === e.slug);
    if (found.length > 1 && e.publisher) found = found.filter((c) => slugify(c.publisher.name) === slugify(e.publisher));
    if (found.length === 1) items.push(...e.ranges.map((r) => ({ edition: found[0]!.id, ...r })));
    else problems.push(`${e.title} : ${found.length ? `plusieurs éditions possibles, précise la colonne « Édition » : ${found.map((c) => (c.name === "Simple" ? `Simple (${c.publisher.name})` : c.name)).join(" ou ")}` : `édition ${e.edition} absente du catalogue`}.`);
  }
  return { items, problems };
}
