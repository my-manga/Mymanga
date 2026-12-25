import { matchVolumes, type BnfRecord } from "./bnf-lib";
import { searchKey } from "../src/lib/text";

/** Noms de la BnF -> nom affiché. Un éditeur absent d'ici (poche, club, roman) est ignoré. */
const PUBLISHERS: [RegExp, string][] = [
  [/^glenat( manga| bd)?$/, "Glénat"], [/^pika$/, "Pika"], [/\bkana$/, "Kana"], [/^ki oon$/, "Ki-oon"], [/^kurokawa$/, "Kurokawa"],
  [/^(kaze|kaze manga|crunchyroll)$/, "Crunchyroll Éditions (ex-Kazé)"], [/^panini\b|\bpanini france$/, "Panini Manga"],
  [/^(delcourt|tonkam|delcourt tonkam|delcourt akata)$/, "Delcourt/Tonkam"], [/^doki doki$|^bamboo$/, "Doki-Doki"], [/^soleil( manga)?$/, "Soleil Manga"],
  [/^ototo$/, "Ototo"], [/^mangetsu$/, "Mangetsu"], [/^akata$/, "Akata"], [/^noeve( grafx)?$/, "Noeve Grafx"], [/^nobi nobi$/, "Nobi nobi !"],
  [/^meian$/, "Meian"], [/^komikku$/, "Komikku"], [/^ankama$/, "Ankama"], [/^casterman$/, "Casterman"], [/^kbooks$/, "Kbooks"], [/^le lezard noir$/, "Le Lézard noir"],
];

export function publisherName(bnf: string): string | null {
  const key = bnf.replace(/\b(editions?|editeurs?|eds?)\b/g, " ").replace(/\s+/g, " ").trim();
  return PUBLISHERS.find(([re]) => re.test(key))?.[1] ?? null;
}

export type FoundIsbn = { isbn: string; number: number; year: number | null; price: number | null };
export type Discovery = { ok: true; publisher: string; count: number; found: number; setIds: string[]; isbns: FoundIsbn[] } | { ok: false; reason: string };

/** Part des tomes 1 à N que la BnF doit connaître pour qu'on croie au nombre N. */
const COVERAGE = 0.85;

/** Trouve l'éditeur et le nombre de tomes d'une série à partir des notices de la BnF. Dans le doute, la série est refusée. */
export function discover(title: string, records: BnfRecord[]): Discovery {
  const usable = records.filter((r) => r.french && r.number !== null && r.isbns.length > 0 && searchKey(r.setTitle) === searchKey(title) && publisherName(r.publisher));
  if (!usable.some((r) => r.setId)) return { ok: false, reason: "aucune série numérotée chez un éditeur de mangas" };

  const numbers = [...new Set(usable.map((r) => r.number!))].filter((n) => n > 0).sort((a, b) => a - b);
  // Le plus grand N sans trop de trous : écarte les numéros aberrants.
  const count = numbers.filter((n, i) => (i + 1) / n >= COVERAGE).at(-1) ?? 0;
  if (count < 2) return { ok: false, reason: "suite de tomes incomplète" };

  const { isbns, details, note } = matchVolumes(title, Array.from({ length: count }, (_, i) => i + 1), usable);
  if (note) return { ok: false, reason: note };
  const found = new Set(isbns.values());
  // Le dernier tome doit appartenir à l'édition retenue, sinon le total vient d'une autre édition.
  const last = Math.max(...found);
  if (found.size / last < COVERAGE) return { ok: false, reason: `trop de trous (${found.size} tomes sur ${last})` };

  const chosen = usable.filter((r) => r.isbns.some((i) => isbns.has(i)));
  const names = chosen.map((r) => publisherName(r.publisher)!);
  const publisher = names.toSorted((a, b) => names.filter((n) => n === b).length - names.filter((n) => n === a).length)[0]!;
  return { ok: true, publisher, count: last, found: found.size, setIds: [...new Set(chosen.flatMap((r) => r.setId ?? []))],
    isbns: [...isbns].map(([isbn, number]) => ({ isbn, number, ...details.get(isbn)! })).sort((a, b) => a.number - b.number || a.isbn.localeCompare(b.isbn)) };
}
