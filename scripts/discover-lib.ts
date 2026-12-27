import { groupLoose, house, matchVolumes, type BnfRecord } from "./bnf-lib";
import { searchKey } from "../src/lib/text";

/** Noms de la BnF -> nom affiché. Un éditeur absent d'ici (poche, club, roman) est ignoré. */
const PUBLISHERS: [RegExp, string][] = [
  [/^glenat( manga| bd)?$/, "Glénat"], [/^pika$/, "Pika"], [/\bkana$/, "Kana"], [/^ki oon$/, "Ki-oon"], [/^kurokawa$/, "Kurokawa"],
  [/^(kaze|kaze manga|crunchyroll)$/, "Crunchyroll Éditions (ex-Kazé)"], [/^panini\b|\bpanini france$/, "Panini Manga"],
  [/^(delcourt|tonkam|delcourt tonkam|delcourt akata)$/, "Delcourt/Tonkam"], [/^doki doki$|^bamboo$/, "Doki-Doki"], [/^soleil( manga)?$/, "Soleil Manga"],
  [/^ototo$/, "Ototo"], [/^mangetsu$/, "Mangetsu"], [/^akata$/, "Akata"], [/^noeve( grafx)?$/, "Noeve Grafx"], [/^nobi nobi$/, "Nobi nobi !"],
  [/^meian$/, "Meian"], [/^komikku$/, "Komikku"], [/^ankama$/, "Ankama"], [/^casterman$/, "Casterman"], [/^kbooks$/, "Kbooks"], [/^le lezard noir$/, "Le Lézard noir"],
  [/^omake( manga| books)?$/, "Omake Books"],
];

export function publisherName(bnf: string): string | null {
  const key = house(bnf);
  return PUBLISHERS.find(([re]) => re.test(key))?.[1] ?? null;
}

export type FoundIsbn = { isbn: string; number: number; year: number | null; price: number | null; listed: string | null };
export type Discovery = { ok: true; publisher: string; count: number; found: number; setIds: string[]; isbns: FoundIsbn[] } | { ok: false; reason: string };

export type Edition = Extract<Discovery, { ok: true }> & { name: string };

/** Part des tomes 1 à N que la BnF doit connaître pour qu'on croie au nombre N. */
const COVERAGE = 0.85;

/** Trouve l'éditeur et le nombre de tomes d'une série à partir des notices de la BnF. Dans le doute, la série est refusée. */
export function discover(title: string, records: BnfRecord[]): Discovery {
  const usable = groupLoose(title, records).filter((r) => r.french && r.number !== null && r.isbns.length > 0 && searchKey(r.setTitle) === searchKey(title) && publisherName(r.publisher));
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

const mode = <T>(xs: T[]) => xs.toSorted((a, b) => xs.filter((x) => x === b).length - xs.filter((x) => x === a).length)[0]!;

/**
 * Toutes les éditions fiables d'une série. L'édition courante s'appelle « Simple ».
 * Les autres portent leur année et leur format, par exemple « de 2017, 22 cm ».
 * À partir de 28 cm, c'est une BD européenne du même titre.
 */
export function discoverEditions(title: string, records: BnfRecord[]): Edition[] {
  records = groupLoose(title, records);
  const main = discover(title, records);
  const editions: (Edition & { height: number })[] = [];
  const sets = Map.groupBy(records.filter((r) => r.setId && r.french && r.number && r.isbns.length > 0 && publisherName(r.publisher) && searchKey(r.setTitle) === searchKey(title)), (r) => r.setId!);
  const height = (rs: BnfRecord[]) => mode(rs.map((r) => parseInt(r.height) || 0));
  if (main.ok) editions.push({ ...main, name: "Simple", height: height(main.setIds.flatMap((id) => sets.get(id) ?? [])) });

  const others = [...sets].map(([id, rs]) => {
    const byIsbn = Map.groupBy(rs.flatMap((r) => r.isbns.map((isbn) => ({ isbn, number: r.number!, year: r.year, price: r.price, listed: r.listed }))), (i) => i.isbn);
    // Un ISBN sur deux tomes différents est une erreur de notice.
    const isbns = [...byIsbn.values()].filter((xs) => new Set(xs.map((x) => x.number)).size === 1).map((xs) => xs[0]!)
      .sort((a, b) => a.number - b.number || a.isbn.localeCompare(b.isbn));
    const numbers = new Set(isbns.map((i) => i.number));
    const years = rs.map((r) => r.year).filter((y) => y !== null);
    return { ok: true as const, publisher: mode(rs.map((r) => publisherName(r.publisher)!)), count: Math.max(0, ...numbers), found: numbers.size, setIds: [id], isbns,
      height: height(rs), year: years.length ? Math.min(...years) : null };
  }).filter((e) => e.count >= 3 && e.found / e.count >= COVERAGE && e.height && e.height < 28 && e.year).sort((a, b) => b.count - a.count);

  for (const { year, ...e } of others) {
    if (editions.some((k) => k.setIds.includes(e.setIds[0]!))) continue;
    // Même éditeur, même format, moins de tomes : une réimpression partielle, pas une autre édition.
    if (editions.some((k) => k.publisher === e.publisher && Math.abs(k.height - e.height) <= 1 && (k.name === "Simple" || k.count > e.count))) continue;
    const name = `de ${year}, ${e.height} cm`;
    const taken = new Set(editions.flatMap((k) => k.isbns.map((i) => i.isbn)));
    if (editions.some((k) => k.publisher === e.publisher && k.name === name) || e.isbns.some((i) => taken.has(i.isbn))) continue;
    editions.push({ ...e, name });
  }
  // Une seule édition fiable : pas besoin de la distinguer.
  return editions.map(({ height: _, ...e }) => (editions.length === 1 ? { ...e, name: "Simple" } : e));
}
