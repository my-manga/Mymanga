import type { BnfRecord } from "./bnf-lib";
import { publisherName } from "./discover-lib";
import { searchKey } from "../src/lib/text";

/** Une édition qui paraît encore : son dernier tome, les tomes qui ont déjà un ISBN et son prix habituel en France. */
export type Known = { id: number; title: string; publisher: string; top: number; with_isbn: number[]; price: number | null };
export type Release = { edition: number; number: number; isbn: string; year: number | null; price: number | null; listed: string | null };

/** Le mot à chercher à la BnF, quand ce n'est pas simplement le nom affiché. */
const HOUSES: Record<string, string> = { "Crunchyroll Éditions": "crunchyroll", "Delcourt/Tonkam": "delcourt tonkam", "Panini Manga": "panini", "Soleil Manga": "soleil", "Doki-Doki": "bamboo doki", "Omake Books": "omake", "Noeve Grafx": "noeve", "Le Lézard noir": "lezard", "Ki-oon": "oon", "Nobi nobi !": "nobi" };
/** Séries que la BnF range sous un autre nom. */
const BNF_TITLES: Record<string, string> = { "hajime no ippo saison 6": "ippo saison 6", "toilet bound hanako kun": "toilet bound", "kaguya sama love is war": "love is war" };
const titleOf = (e: Known) => BNF_TITLES[searchKey(e.title)] ?? searchKey(e.title);
/** « Pokémon X-Y, la grande aventure » et « Pokémon - La grande aventure, X-Y » : mêmes mots, autre ordre. */
const words = (s: string) => searchKey(s).split(" ").sort().join(" ");
const plain = (publisher: string) => publisher.replace(/ \(ex-.+\)$/, "");

const BEHIND = 3; // tomes récents dont l'ISBN manque
const AHEAD = 3;

/** Les numéros à chercher : les prochains tomes, et les derniers parus s'il leur manque un ISBN. */
export const nextNumbers = (e: Known) =>
  Array.from({ length: BEHIND + AHEAD }, (_, i) => e.top - BEHIND + 1 + i).filter((n) => n > 0 && !e.with_isbn.includes(n));

export const toFetch = (editions: Known[]) => editions.map((e) => ({ title: titleOf(e), publisher: searchKey(HOUSES[plain(e.publisher)] ?? e.publisher), numbers: nextNumbers(e) })).filter((w) => w.numbers.length > 0);

/**
 * Nouveaux tomes des éditions déjà au catalogue. Dans le doute, rien n'est ajouté :
 * un tome absent se corrige, un mauvais ISBN envoie acheter le mauvais livre.
 */
export function findReleases(records: BnfRecord[], editions: Known[], since: number): Release[] {
  const found = new Map<string, { edition: Known; record: BnfRecord }[]>();
  for (const r of records) {
    // Une notice ancienne au même numéro vient d'une autre édition.
    if (!r.french || !r.number || !r.isbns.length || (r.year ?? 0) < since) continue;
    const publisher = plain(publisherName(r.publisher) ?? "");
    const near = editions.filter((e) => plain(e.publisher) === publisher && nextNumbers(e).includes(r.number!)
      && (r.price === null || e.price === null || Math.abs(r.price - e.price) <= e.price * 0.35));
    // « Boruto, two blue vortex » d'abord; sinon « Boruto » tout court.
    const named = (name: string) => near.filter((e) => words(titleOf(e)) === words(name));
    const full = named(`${r.setTitle} ${r.subtitle ?? ""}`);
    const fits = full.length ? full : named(r.setTitle);
    if (fits.length !== 1) continue; // deux éditions possibles
    const key = `${fits[0]!.id}|${r.number}`;
    found.set(key, [...(found.get(key) ?? []), { edition: fits[0]!, record: r }]);
  }
  return [...found.values()].flatMap((hits) => {
    // Édition simple et collector le même jour : la simple est celle au prix habituel.
    const gap = (h: (typeof hits)[number]) => (h.record.price === null || h.edition.price === null ? Infinity : Math.abs(h.record.price - h.edition.price));
    const [best, second] = hits.toSorted((a, b) => gap(a) - gap(b));
    if (second && gap(second) === gap(best!) && second.record.isbns.join() !== best!.record.isbns.join()) return [];
    const { edition, record: r } = best!;
    return r.isbns.map((isbn) => ({ edition: edition.id, number: r.number!, isbn, year: r.year, price: r.price, listed: r.listed }));
  });
}

export type Details = { isbn: string; pages: number | null; height: number | null; authors: string[] | null; age: number | null; summary: string | null };

/** Ce que la fiche d'un tome affiche. Plusieurs notices pour un ISBN : chaque information vient de la première qui l'a. */
export function detailsOf(records: BnfRecord[], isbns: string[]): Details[] {
  return isbns.flatMap((isbn) => {
    const mine = records.filter((r) => r.isbns.includes(isbn));
    const authors = mine.find((r) => r.authors?.length)?.authors ?? null;
    const height = mine.map((r) => parseInt(r.height)).find((h) => h >= 10 && h <= 40) ?? null;
    const [pages, age] = [mine.find((r) => r.pages)?.pages ?? null, mine.find((r) => r.age)?.age ?? null];
    const summary = mine.find((r) => r.summary)?.summary ?? null;
    return authors || height || pages || age || summary ? [{ isbn, pages, height, authors, age, summary }] : [];
  });
}
