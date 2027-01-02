import { searchKey } from "../src/lib/text";

/** Le type, les genres et les années de parution d'une série, selon Wikidata (données CC0). */
export type Title = { id: number; title: string; authors: string[] };
export type SeriesFacts = { id: number; audience: string | null; genres: string[]; started: number | null; ended: number | null; origin: string | null };
export type Fact = { s: string; k: string; v: string };
type Item = Record<string, string[]>;

const TYPES = "VALUES ?type { wd:Q21198342 wd:Q8274 wd:Q747381 wd:Q74262765 } ?s wdt:P31 ?type.";
const [NOVEL, MANHWA] = ["Q747381", "Q74262765"];
// D'abord tous les noms, puis les détails des seules séries reconnues : tout demander d'un coup dépasse le temps permis.
const NAMES = `SELECT DISTINCT ?s ("name" AS ?k) ?v WHERE { ${TYPES} { ?s rdfs:label ?v } UNION { ?s skos:altLabel ?v } FILTER(lang(?v) IN ("fr", "en")) }`;
const facts = (ids: string[]) => `SELECT DISTINCT ?s ?k ?v WHERE { VALUES ?s { ${ids.map((s) => `<${s}>`).join(" ")} }
  { VALUES (?p ?k) { (wdt:P31 "type") (wdt:P136 "genre") (wdt:P2360 "audience") (wdt:P50 "author") (wdt:P110 "author") (wdt:P580 "start") (wdt:P582 "end") }
    ?s ?p ?o. OPTIONAL { ?o rdfs:label ?label. FILTER(lang(?label) = "fr") }
    BIND(IF(?p = wdt:P31, STR(?o), COALESCE(?label, STR(YEAR(?o)))) AS ?v) FILTER(BOUND(?v)) }
  UNION { ?page schema:about ?s; schema:isPartOf <https://fr.wikipedia.org/>; schema:name ?v. BIND("article" AS ?k) } }`;

const AUDIENCES: Record<string, string> = { shonen: "Shōnen", seinen: "Seinen", shojo: "Shōjo", josei: "Josei", kodomo: "Kodomo" };
/** « manga ou anime d'aventure » et « fiction d'aventures » : même genre. Le reste, rare ou réservé aux adultes, est ignoré. */
const GENRES: [RegExp, string][] = [
  [/dark fantasy/, "Dark fantasy"], [/isekai/, "Isekai"], [/fantasy/, "Fantasy"], [/action/, "Action"], [/aventure/, "Aventure"], [/science fiction/, "Science-fiction"], [/cyberpunk/, "Cyberpunk"],
  [/post apocalyptique|fiction apocalyptique/, "Post-apocalyptique"], [/horreur|horror/, "Horreur"], [/mystere/, "Mystère"], [/thriller/, "Thriller"], [/psychologique/, "Psychologique"],
  [/sport|spokon/, "Sport"], [/romantique|romance/, "Romance"], [/comi(que|die)|comedie/, "Comédie"], [/drama|drame/, "Drame"], [/milieu scolaire/, "Vie scolaire"],
  [/histoires de vie|tranche de vie|iyashikei/, "Tranche de vie"], [/magical girl/, "Magical girl"], [/mecha/, "Mecha"], [/histori/, "Historique"], [/surnaturel/, "Surnaturel"], [/gourmet|cuisine/, "Cuisine"], [/super ?heros/, "Superhéros"],
];

export const audienceOf = (labels: string[]) => {
  const found = [...new Set(labels.map((l) => AUDIENCES[searchKey(l)]).filter((a) => a !== undefined))];
  return found.length === 1 ? found[0]! : null; // « seinen et shōnen » à la fois : on ne tranche pas
};
export const genresOf = (labels: string[]) => {
  const found = new Set(labels.flatMap((l) => GENRES.filter(([re]) => re.test(searchKey(l))).map(([, name]) => name)));
  if (found.has("Dark fantasy") || found.has("Isekai")) found.delete("Fantasy");
  return GENRES.map(([, name]) => name).filter((name) => found.has(name)).slice(0, 4);
};

const key = (title: string) => searchKey(title).replace(/ /g, "");
const isNovel = (h: Item) => !!h.type?.length && h.type.every((t) => t.endsWith(NOVEL!));
const keysOf = (title: string) => [key(title), key(title.replace(/, saison \d+$/, ""))];
/** « Oda Eiichiro » et « Eiichirō Oda » : un nom assez long en commun suffit, le titre concorde déjà. */
const sameAuthor = (a: string[], b: string[]) => {
  const words = new Set(a.flatMap((n) => searchKey(n).split(" ")).filter((w) => w.length > 2));
  return b.some((n) => searchKey(n).split(" ").some((w) => words.has(w)));
};

/** Dans le doute, rien : deux séries du même nom sans auteur connu restent sans fiche. */
function candidates(titles: Title[], known: Fact[]): { id: number; hits: Item[] }[] {
  const items = new Map<string, Item>();
  const named = new Map<string, Set<string>>();
  for (const { s, k, v } of known) {
    if (k === "name") named.set(key(v), (named.get(key(v)) ?? new Set()).add(s));
    else { const item = items.get(s) ?? {}; (item[k] ??= []).push(v); items.set(s, item); }
  }
  return titles.map(({ id, title, authors }) => {
    const ids = keysOf(title).map((k) => named.get(k)).find((found) => found) ?? [];
    let hits = [...ids].map((s) => items.get(s) ?? {});
    const signed = hits.filter((h) => h.author && sameAuthor(authors, h.author));
    if (signed.length) hits = signed;
    else if (authors.length) hits = hits.filter((h) => !h.author); // un autre auteur : une autre œuvre
    const comics = hits.filter((h) => !isNovel(h));
    return { id, hits: comics.length ? comics : hits };
  });
}

export function matchSeries(titles: Title[], known: Fact[]): SeriesFacts[] {
  return candidates(titles, known).flatMap(({ id, hits }) => {
    if (hits.length !== 1) return [];
    const hit = hits[0]!;
    const years = (k: string) => (isNovel(hit) ? [] : (hit[k] ?? []).map(Number).filter((y) => y > 1900 && y < 2100)); // les dates du roman ne sont pas celles du manga
    const [started, ended] = [Math.min(...years("start")), Math.max(...years("end"))];
    const row: SeriesFacts = {
      id, audience: audienceOf(hit.audience ?? []) ?? audienceOf(hit.genre ?? []), genres: genresOf(hit.genre ?? []),
      started: Number.isFinite(started) ? started : null, ended: Number.isFinite(ended) && ended >= (Number.isFinite(started) ? started : 0) ? ended : null,
      origin: hit.type?.some((t) => t.endsWith(MANHWA!)) ? "Corée du Sud" : null,
    };
    return row.audience || row.genres.length || row.started || row.ended || row.origin ? [row] : [];
  });
}

async function ask(query: string): Promise<Fact[]> {
  const res = await fetch("https://query.wikidata.org/sparql", { method: "POST", body: new URLSearchParams({ query, format: "json" }), headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(58_000) });
  if (!res.ok) throw new Error(`Wikidata : ${res.status}`);
  const { results } = (await res.json()) as { results: { bindings: Record<keyof Fact, { value: string }>[] } };
  return results.bindings.map((b) => ({ s: b.s.value, k: b.k.value, v: b.v.value }));
}

/** L'article de Wikipédia en français de chaque série reconnue. Deux articles possibles : aucun. */
export const matchArticles = (titles: Title[], known: Fact[]) =>
  candidates(titles, known).flatMap(({ id, hits }) => { const found = [...new Set(hits.flatMap((h) => h.article ?? []))]; return found.length === 1 ? [{ id, article: found[0]! }] : []; });

async function read(titles: Title[]): Promise<Fact[]> {
  if (!titles.length) return [];
  const wanted = new Set(titles.flatMap((t) => keysOf(t.title)));
  const names = (await ask(NAMES)).filter((f) => wanted.has(key(f.v)));
  const ids = [...new Set(names.map((f) => f.s))];
  return ids.length ? names.concat(await ask(facts(ids))) : [];
}

export const findSeries = async (titles: Title[]) => matchSeries(titles, await read(titles));
export const findArticles = async (titles: Title[]) => matchArticles(titles, await read(titles));
