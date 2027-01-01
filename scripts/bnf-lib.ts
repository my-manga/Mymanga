import { XMLParser } from "fast-xml-parser";
import { toIsbn10, toIsbn13 } from "../src/lib/isbn";
import { searchKey } from "../src/lib/text";

export type BnfRecord = {
  setId: string | null; setTitle: string; number: number | null;
  isbns: string[]; publisher: string; price: number | null; height: string; year: number | null; listed: string | null; french: boolean;
  subtitle?: string; pages?: number | null; age?: number | null; authors?: string[]; summary?: string | null;
};
export type Match = { isbns: Map<string, number>; details: Map<string, { year: number | null; price: number | null; listed: string | null }>; note?: string };

const PAGE = 100;
const MAX_RECORDS = 1500;
const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, isArray: (n) => ["record", "datafield", "subfield"].includes(n) });
type Sub = { "@_code": string; "#text"?: string };
type Field = { "@_tag": string; subfield?: Sub[] };

/** « tome 110 », « [105] », « T.22 » -> nombre. « 21-22 » et « VII » sont des regroupements ou d'autres éditions : ignorés. */
export function volumeNumber(raw: string | undefined): number | null {
  const m = /^\D*(\d{1,3})\D*$/.exec(raw ?? "");
  return m ? Number(m[1]) : null;
}

/** « Prénom Nom » des auteurs et dessinateurs; les traducteurs et adaptateurs (730, 010) sont laissés de côté. */
function authorsOf(fields: Field[]): string[] {
  const names = fields.filter((f) => /^70[012]$/.test(f["@_tag"])).flatMap((f) => {
    const sub = (code: string) => (f.subfield ?? []).filter((s) => s["@_code"] === code).map((s) => (s["#text"] ?? "").trim());
    const roles = sub("4");
    return roles.length > 0 && roles.every((r) => r === "730" || r === "010") ? [] : [[...sub("b").slice(0, 1), ...sub("a").slice(0, 1)].join(" ")];
  });
  return [...new Set(names.filter(Boolean))].slice(0, 4);
}

const NAMED: Record<string, string> = { NewLine: " ", Tab: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", comma: ",", period: ".", excl: "!", quest: "?", colon: ":", semi: ";", lpar: "(", rpar: ")", times: "×", hellip: "…", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", oelig: "œ", OElig: "Œ", starf: "★" };
const decode = (text: string) => text.replace(/&(?:#(\d{2,6})|#x([\da-f]{2,5})|(\w{2,8}));/gi, (whole, dec?: string, hex?: string, name?: string) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  return code ? code <= 0x10ffff ? String.fromCodePoint(code) : "" : NAMED[name!] ?? whole;
});

const VOWEL = "[aeiouyhàâéèêëîïôœAEIOUYHÀÂÉÈÊËÎÏÔŒ]";
const LOST = new RegExp(`(^|[^\\p{L}\\p{N}'’.-])((?:l|d|qu|n|s|c|j|m|lorsqu|jusqu|puisqu|quoiqu|presqu) +(?=${VOWEL})|t +(?=${VOWEL})(?!(?:ils?|elles?|on)(?!\\p{L}))|quelqu +(?=une?(?!\\p{L}))|aujourd +(?=hui(?!\\p{L})))`, "gu");
// Au début d'une phrase. « L est un détective » : L et N sont aussi des personnages.
const LOST_FIRST = new RegExp(`(^|[.!?…«"“(:] *)(L|D|Qu|N|S|C|J|Lorsqu|Jusqu|Puisqu|Aujourd|Quelqu) +(?=${VOWEL})(?<!(?:L|N) +(?=(?:est|et|a|à|ou|y|en)(?!\\p{L})))`, "gu");

/**
 * La BnF reçoit des textes dont certains caractères ont perdu la moitié de leur code : « œ » (U+0153) devient « S » (U+0053),
 * « … » (U+2026) devient « & », et l'apostrophe « ’ » (U+2019) un caractère invisible qu'elle remplace par une espace.
 */
function mend(text: string): string {
  return text
    .replace(/(?<=[\p{Ll}\p{N}!?»])&(?=\p{Lu})/gu, "… ").replace(/(?<=[\p{Ll}\p{N}!?»])&(?!\p{Ll})/gu, "…").replace(/ &(?= *$| +(?:et|ou|mais) )/g, "…")
    .replace(/(?<!\p{L})(contrec|ranc|ch|c|s|m|n|v|b|man)S(?=u(?:[rvdfx]|s?(?!\p{L})))/gu, "$1œ").replace(/(?<!\p{L})S(?=uvr|il(?!\p{L}))/gu, "œ")
    .replace(LOST, (_, before: string, word: string) => `${before}${word.trimEnd()}'`).replace(LOST_FIRST, "$1$2'").replace(/(?<=\b[Cc]hefs?-d) +(?=œuvre)/g, "'");
}

/** Le résumé de l'éditeur : sans balises, caractères réparés, phrases séparées, coupé à la fin d'une phrase s'il est très long. */
export function tidySummary(raw: string | undefined): string | null {
  const plain = decode(raw ?? "").normalize("NFC").replace(/<[^>]*>/g, " ").replace(/[\u200b\ufeff]|\p{Cc}(?<![\t\n\r])/gu, "").replace(/\s+/g, " ").trim();
  const text = mend(plain).replace(/([a-zà-ÿœ]\s?[.!?…]+)(?=[A-ZÀ-Ý«])/g, "$1 ").replace(/ +(?=[.,](?:\s|$))/g, "").trim();
  if (text.length < 40) return null; // « Manga. » ne résume rien
  if (text.length <= 1500) return text;
  const cut = text.slice(0, 1500);
  return cut.slice(0, Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? ")) + 1) || `${cut.trimEnd()}…`;
}

/** « One Piece - Édition originale - Tome 113 », « A Couple of Cuckoos T11 » : le numéro n'est que dans le titre. */
const IN_TITLE = /^(.+?)(?:\s+-\s+[ée]dition originale)?[\s,-]+(?:t|tome|vol|volume)\.?\s*0*(\d{1,3})$/i;

/** La série et le numéro d'une notice, que la BnF n'écrit pas toujours au même endroit. */
function placeOf(get: (tag: string, code: string) => string[]): { title: string; number: number | null } {
  const [title = ""] = get("200", "a");
  const own = get("200", "h")[0];
  const [set] = get("461", "t");
  if (set !== undefined) {
    const number = volumeNumber(get("461", "v")[0]);
    // Deux numéros différents pour la même série : l'un des deux est faux, et rien ne dit lequel. Un sous-titre, lui, a sa propre numérotation.
    const doubt = own !== undefined && volumeNumber(own) !== null && number !== null && volumeNumber(own) !== number && searchKey(title) === searchKey(set);
    return { title: set, number: doubt ? null : number };
  }
  if (own !== undefined) return { title, number: volumeNumber(own) };
  const [inCollection] = get("225", "v");
  const m = inCollection === undefined ? IN_TITLE.exec(title.trim()) : null;
  // Sans ensemble ni numéro, 225 donne parfois la série, parfois seulement la collection (« Shônen »).
  return m ? { title: m[1]!, number: Number(m[2]) } : { title: get("225", "a")[0] ?? title, number: volumeNumber(inCollection) };
}

export function parseRecords(xml: string): { total: number; records: BnfRecord[] } {
  const res = parser.parse(xml).searchRetrieveResponse;
  if (!res || res.diagnostics) throw new Error("Réponse BnF inattendue.");
  const raw = (res.records?.record ?? []) as { recordData?: { record?: { datafield?: Field[] }[] } }[];
  return {
    total: Number(res.numberOfRecords),
    records: raw.map((r) => {
      const fields = r.recordData?.record?.[0]?.datafield ?? []; // certaines notices arrivent vides
      // Les caractères U+0088/U+0089 encadrent les articles non classés (« L' »).
      const get = (tag: string, code: string) => fields.filter((f) => f["@_tag"] === tag)
        .flatMap((f) => (f.subfield ?? []).filter((s) => s["@_code"] === code).map((s) => (s["#text"] ?? "").replace(/[\u0088\u0089\u0098\u009c]|&#(?:136|137|152|156);/g, "").trim()));
      const { title, number } = placeOf(get);
      const price = /(\d+)[.,]?(\d{0,2})\s*(?:EUR|€)/.exec(get("010", "d")[0] ?? "");
      return {
        setId: get("461", "0")[0] ?? null,
        setTitle: title,
        number,
        isbns: [...new Set([...get("010", "a"), ...get("073", "a")].map(toIsbn13).filter((i) => i !== null))],
        publisher: searchKey(get("210", "c")[0] ?? get("214", "c")[0] ?? ""),
        price: price ? Number(`${price[1]}.${price[2] || 0}`) : null,
        height: get("215", "d")[0] ?? "",
        year: Number(/(?:19|20)\d{2}/.exec(get("210", "d")[0] ?? get("214", "d")[0] ?? "")?.[0]) || null,
        listed: /^(\d{4})(\d{2})(\d{2})/.exec(get("100", "a")[0] ?? "")?.slice(1).join("-") ?? null, // jour d'entrée de la notice
        french: get("101", "a")[0] === "fre",
        subtitle: get("200", "e")[0] ?? "",
        pages: Number(/(\d{2,4})\s*(?:p\b|pages)/.exec(get("215", "a")[0] ?? "")?.[1]) || null,
        age: Number(/partir de (\d{1,2}) ans/.exec(get("333", "a").join(" "))?.[1]) || null,
        authors: authorsOf(fields),
        summary: tidySummary(get("330", "a")[0]),
      };
    }),
  };
}

/** « pika ed », « pika edition » et « pika editions » sont la même maison. */
export const house = (publisher: string) => publisher.replace(/\b(editions?|editeurs?|eds?)\b/g, " ").replace(/\s+/g, " ").trim();

/** Une série récente n'a souvent aucun ensemble à la BnF : ses notices isolées en forment un si elles couvrent plus de tomes. */
export function groupLoose(title: string, records: BnfRecord[]): BnfRecord[] {
  const mine = records.filter((r) => r.french && r.number !== null && r.isbns.length > 0 && searchKey(r.setTitle) === searchKey(title));
  const size = (rs: BnfRecord[]) => new Set(rs.map((r) => r.number)).size;
  const biggest = Math.max(0, ...[...Map.groupBy(mine.filter((r) => r.setId), (r) => r.setId)].map(([, rs]) => size(rs)));
  const loose = [...Map.groupBy(mine.filter((r) => !r.setId && r.height), (r) => `${searchKey(title)}|${house(r.publisher)}|${r.height}`)]
    .filter(([, rs]) => size(rs) >= 2 && size(rs) > biggest);
  const id = new Map(loose.flatMap(([key, rs]) => rs.map((r) => [r, key] as const)));
  return records.map((r) => (id.has(r) ? { ...r, setId: id.get(r)! } : r));
}

const median = (xs: number[]) => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)];

/**
 * Choisit l'ensemble BnF qui couvre le mieux l'édition, puis complète avec les notices récentes isolées.
 * En cas de doute, on laisse un trou : un ISBN absent est moins grave qu'un ISBN faux.
 */
export function matchVolumes(title: string, numbers: number[], records: BnfRecord[]): Match {
  const wanted = new Set(numbers);
  const none = (note: string): Match => ({ isbns: new Map(), details: new Map(), note });
  const titles = new Set([searchKey(title), searchKey(title.split(" - ")[0]!)]);
  const usable = groupLoose(title, records).filter((r) => r.french && r.isbns.length > 0 && titles.has(searchKey(r.setTitle)));

  const sets = new Map<string, BnfRecord[]>();
  for (const r of usable) if (r.setId) sets.set(r.setId, [...(sets.get(r.setId) ?? []), r]);
  const coverage = (rs: BnfRecord[]) => new Set(rs.map((r) => r.number).filter((n) => n !== null && wanted.has(n))).size;
  const ranked = [...sets.values()].map((rs) => ({ rs, n: coverage(rs) })).sort((a, b) => b.n - a.n);
  const [best, second] = ranked;
  if (!best || best.n === 0) return none("aucune édition numérotée trouvée");
  if (second && second.n > best.n * 0.75) return none(`deux éditions trop semblables (${best.n} et ${second.n} tomes), précise l'édition`);
  if (best.n < numbers.length / 3) return none(`trop peu de tomes trouvés (${best.n} sur ${numbers.length})`);

  const isbns = new Map<string, number>();
  const details: Match["details"] = new Map();
  const conflicts = new Set<string>();
  const put = (r: BnfRecord) => r.isbns.forEach((i) => {
    if (isbns.has(i) && isbns.get(i) !== r.number) conflicts.add(i);
    isbns.set(i, r.number!);
    details.set(i, { year: r.year, price: r.price, listed: r.listed });
  });
  best.rs.filter((r) => r.number !== null && wanted.has(r.number)).forEach(put);

  const covered = new Set(isbns.values());
  const publishers = new Set(best.rs.map((r) => house(r.publisher)));
  const heights = new Set(best.rs.map((r) => r.height));
  const price = median(best.rs.map((r) => r.price).filter((p) => p !== null));
  const extra = new Map<number, BnfRecord[]>();
  for (const r of usable) {
    if (r.setId || r.number === null || !wanted.has(r.number) || covered.has(r.number)) continue;
    const samePrice = price !== undefined && r.price !== null && Math.abs(r.price - price) <= price * 0.35;
    // La BnF arrondit parfois le format d'un tome récent au centimètre voisin : on l'accepte si le prix est presque identique.
    const nearHeight = [...heights].some((h) => Math.abs(parseInt(h) - parseInt(r.height)) === 1) && price !== undefined && r.price !== null && Math.abs(r.price - price) <= price * 0.1;
    if (publishers.has(house(r.publisher)) && (r.height ? (heights.has(r.height) && (r.price === null || samePrice)) || nearHeight : samePrice)) extra.set(r.number, [...(extra.get(r.number) ?? []), r]);
  }
  for (const rs of extra.values()) if (new Set(rs.flatMap((r) => r.isbns)).size === 1) put(rs[0]!);
  conflicts.forEach((i) => isbns.delete(i));
  return { isbns, details };
}

export const fetchRecords = (title: string) => search(`bib.title all "${searchKey(title)}" and bib.doctype any "a"`);
export const fetchByIsbn = (isbns: string[]) => search(isbns.map((i) => `bib.isbn any "${[i, toIsbn10(i)].filter(Boolean).join(" ")}"`).join(" or "));

/** Des tomes précis de plusieurs séries, en une seule requête. La BnF ne date pas toutes ses notices : on ne peut pas chercher « depuis telle date ». */
export const fetchVolumes = (wanted: { title: string; publisher: string; numbers: number[] }[]) =>
  search(wanted.map((w) => `(bib.title all "${searchKey(w.title)}" and bib.title any "${w.numbers.join(" ")}" and bib.publisher any "${w.publisher}")`).join(" or "));

async function search(query: string): Promise<BnfRecord[]> {
  const out: BnfRecord[] = [];
  for (let start = 1; start <= MAX_RECORDS; start += PAGE) {
    const url = new URL("https://catalogue.bnf.fr/api/SRU");
    url.search = new URLSearchParams({ version: "1.2", operation: "searchRetrieve", query, recordSchema: "unimarcXchange", maximumRecords: String(PAGE), startRecord: String(start) }).toString();
    const page = await retry(async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw new Error(`BnF ${res.status}`);
      return parseRecords(await res.text());
    });
    out.push(...page.records);
    if (start + PAGE > page.total) break;
  }
  return out;
}

async function retry<T>(job: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await job(); } catch (e) {
      if (i === tries) throw e;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}
