import { XMLParser } from "fast-xml-parser";
import { toIsbn13 } from "../src/lib/isbn";
import { searchKey } from "../src/lib/text";

export type BnfRecord = {
  setId: string | null; setTitle: string; number: number | null;
  isbns: string[]; publisher: string; price: number | null; height: string; year: number | null; french: boolean;
};
export type Match = { isbns: Map<string, number>; details: Map<string, { year: number | null; price: number | null }>; note?: string };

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
        .flatMap((f) => (f.subfield ?? []).filter((s) => s["@_code"] === code).map((s) => (s["#text"] ?? "").replace(/[\u0088\u0089\u0098\u009c]/g, "").trim()));
      const has461 = get("461", "t").length > 0;
      const price = /(\d+)[.,]?(\d{0,2})\s*(?:EUR|€)/.exec(get("010", "d")[0] ?? "");
      return {
        setId: get("461", "0")[0] ?? null,
        setTitle: (has461 ? get("461", "t")[0] : get("225", "a")[0] ?? get("200", "a")[0]) ?? "",
        number: volumeNumber(has461 ? get("461", "v")[0] : get("225", "v")[0] ?? get("200", "h")[0]),
        isbns: [...new Set([...get("010", "a"), ...get("073", "a")].map(toIsbn13).filter((i) => i !== null))],
        publisher: searchKey(get("210", "c")[0] ?? get("214", "c")[0] ?? ""),
        price: price ? Number(`${price[1]}.${price[2] || 0}`) : null,
        height: get("215", "d")[0] ?? "",
        year: Number(/(?:19|20)\d{2}/.exec(get("210", "d")[0] ?? get("214", "d")[0] ?? "")?.[0]) || null,
        french: get("101", "a")[0] === "fre",
      };
    }),
  };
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
  const usable = records.filter((r) => r.french && r.isbns.length > 0 && titles.has(searchKey(r.setTitle)));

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
    details.set(i, { year: r.year, price: r.price });
  });
  best.rs.filter((r) => r.number !== null && wanted.has(r.number)).forEach(put);

  const covered = new Set(isbns.values());
  const publishers = new Set(best.rs.map((r) => r.publisher));
  const heights = new Set(best.rs.map((r) => r.height));
  const price = median(best.rs.map((r) => r.price).filter((p) => p !== null));
  const extra = new Map<number, BnfRecord[]>();
  for (const r of usable) {
    if (r.setId || r.number === null || !wanted.has(r.number) || covered.has(r.number)) continue;
    const samePrice = price !== undefined && r.price !== null && Math.abs(r.price - price) <= price * 0.35;
    if (publishers.has(r.publisher) && (r.height ? heights.has(r.height) && (r.price === null || samePrice) : samePrice)) extra.set(r.number, [...(extra.get(r.number) ?? []), r]);
  }
  for (const rs of extra.values()) if (new Set(rs.flatMap((r) => r.isbns)).size === 1) put(rs[0]!);
  conflicts.forEach((i) => isbns.delete(i));
  return { isbns, details };
}

export async function fetchRecords(title: string): Promise<BnfRecord[]> {
  const query = `bib.title all "${searchKey(title)}" and bib.doctype any "a"`;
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
