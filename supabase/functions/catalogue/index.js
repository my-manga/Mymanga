// scripts/bnf-lib.ts
import { XMLParser } from "fast-xml-parser";

// src/lib/isbn.ts
var checkDigit = (first12) => (10 - [...first12].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10) % 10;
function toIsbn13(raw) {
  const s = raw.replace(/[-\s]/g, "").toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) return checkDigit(s.slice(0, 12)) === Number(s[12]) ? s : null;
  if (!/^\d{9}[\dX]$/.test(s)) return null;
  const sum = [...s].reduce((n, c, i) => n + (c === "X" ? 10 : Number(c)) * (10 - i), 0);
  if (sum % 11) return null;
  const body = `978${s.slice(0, 9)}`;
  return body + checkDigit(body);
}
function toIsbn10(isbn13) {
  if (!isbn13.startsWith("978")) return null;
  const body = isbn13.slice(3, 12);
  const check = (11 - [...body].reduce((n, c, i) => n + Number(c) * (10 - i), 0) % 11) % 11;
  return body + (check === 10 ? "X" : check);
}

// src/lib/text.ts
var searchKey = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// scripts/bnf-lib.ts
var PAGE = 100;
var MAX_RECORDS = 1500;
var parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, isArray: (n) => ["record", "datafield", "subfield"].includes(n) });
function volumeNumber(raw) {
  const m = /^\D*(\d{1,3})\D*$/.exec(raw ?? "");
  return m ? Number(m[1]) : null;
}
function authorsOf(fields) {
  const names = fields.filter((f) => /^70[012]$/.test(f["@_tag"])).flatMap((f) => {
    const sub = (code) => (f.subfield ?? []).filter((s) => s["@_code"] === code).map((s) => (s["#text"] ?? "").trim());
    const roles = sub("4");
    return roles.length > 0 && roles.every((r) => r === "730" || r === "010") ? [] : [[...sub("b").slice(0, 1), ...sub("a").slice(0, 1)].join(" ")];
  });
  return [...new Set(names.filter(Boolean))].slice(0, 4);
}
var NAMED = { NewLine: " ", Tab: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", comma: ",", period: ".", excl: "!", quest: "?", colon: ":", semi: ";", lpar: "(", rpar: ")", times: "×", hellip: "…", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", oelig: "œ", OElig: "Œ", starf: "★" };
var decode = (text) => text.replace(/&(?:#(\d{2,6})|#x([\da-f]{2,5})|(\w{2,8}));/gi, (whole, dec, hex, name) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  return code ? code <= 1114111 ? String.fromCodePoint(code) : "" : NAMED[name] ?? whole;
});
var VOWEL = "[aeiouyhàâéèêëîïôœAEIOUYHÀÂÉÈÊËÎÏÔŒ]";
var LOST = new RegExp(`(^|[^\\p{L}\\p{N}'’.-])((?:l|d|qu|n|s|c|j|m|lorsqu|jusqu|puisqu|quoiqu|presqu) +(?=${VOWEL})|t +(?=${VOWEL})(?!(?:ils?|elles?|on)(?!\\p{L}))|quelqu +(?=une?(?!\\p{L}))|aujourd +(?=hui(?!\\p{L})))`, "gu");
var LOST_FIRST = new RegExp(`(^|[.!?…«"“(:] *)(L|D|Qu|N|S|C|J|Lorsqu|Jusqu|Puisqu|Aujourd|Quelqu) +(?=${VOWEL})(?<!(?:L|N) +(?=(?:est|et|a|à|ou|y|en)(?!\\p{L})))`, "gu");
function mend(text) {
  return text.replace(/(?<=[\p{Ll}\p{N}!?»])&(?=\p{Lu})/gu, "… ").replace(/(?<=[\p{Ll}\p{N}!?»])&(?!\p{Ll})/gu, "…").replace(/ &(?= *$| +(?:et|ou|mais) )/g, "…").replace(/(?<!\p{L})(contrec|ranc|ch|c|s|m|n|v|b|man)S(?=u(?:[rvdfx]|s?(?!\p{L})))/gu, "$1œ").replace(/(?<!\p{L})S(?=uvr|il(?!\p{L}))/gu, "œ").replace(LOST, (_, before, word) => `${before}${word.trimEnd()}'`).replace(LOST_FIRST, "$1$2'").replace(/(?<=\b[Cc]hefs?-d) +(?=œuvre)/g, "'");
}
function tidySummary(raw) {
  const plain2 = decode(raw ?? "").normalize("NFC").replace(/<[^>]*>/g, " ").replace(/[\u200b\ufeff]|\p{Cc}(?<![\t\n\r])/gu, "").replace(/\s+/g, " ").trim();
  const text = mend(plain2).replace(/([a-zà-ÿœ]\s?[.!?…]+)(?=[A-ZÀ-Ý«])/g, "$1 ").replace(/ +(?=[.,](?:\s|$))/g, "").trim();
  if (text.length < 40) return null;
  if (text.length <= 1500) return text;
  const cut = text.slice(0, 1500);
  return cut.slice(0, Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? ")) + 1) || `${cut.trimEnd()}…`;
}
var IN_TITLE = /^(.+?)(?:\s+-\s+[ée]dition originale)?[\s,-]+(?:t|tome|vol|volume)\.?\s*0*(\d{1,3})$/i;
function placeOf(get2) {
  const [title = ""] = get2("200", "a");
  const own = get2("200", "h")[0];
  const [set] = get2("461", "t");
  if (set !== void 0) {
    const number = volumeNumber(get2("461", "v")[0]);
    const doubt = own !== void 0 && volumeNumber(own) !== null && number !== null && volumeNumber(own) !== number && searchKey(title) === searchKey(set);
    return { title: set, number: doubt ? null : number };
  }
  if (own !== void 0) return { title, number: volumeNumber(own) };
  const [inCollection] = get2("225", "v");
  const m = inCollection === void 0 ? IN_TITLE.exec(title.trim()) : null;
  return m ? { title: m[1], number: Number(m[2]) } : { title: get2("225", "a")[0] ?? title, number: volumeNumber(inCollection) };
}
function parseRecords(xml) {
  const res = parser.parse(xml).searchRetrieveResponse;
  if (!res || res.diagnostics) throw new Error("Réponse BnF inattendue.");
  const raw = res.records?.record ?? [];
  return {
    total: Number(res.numberOfRecords),
    records: raw.map((r) => {
      const fields = r.recordData?.record?.[0]?.datafield ?? [];
      const get2 = (tag, code) => fields.filter((f) => f["@_tag"] === tag).flatMap((f) => (f.subfield ?? []).filter((s) => s["@_code"] === code).map((s) => (s["#text"] ?? "").replace(/[\u0088\u0089\u0098\u009c]|&#(?:136|137|152|156);/g, "").trim()));
      const { title, number } = placeOf(get2);
      const price = /(\d+)[.,]?(\d{0,2})\s*(?:EUR|€)/.exec(get2("010", "d")[0] ?? "");
      return {
        setId: get2("461", "0")[0] ?? null,
        setTitle: title,
        number,
        isbns: [...new Set([...get2("010", "a"), ...get2("073", "a")].map(toIsbn13).filter((i) => i !== null))],
        publisher: searchKey(get2("210", "c")[0] ?? get2("214", "c")[0] ?? ""),
        price: price ? Number(`${price[1]}.${price[2] || 0}`) : null,
        height: get2("215", "d")[0] ?? "",
        year: Number(/(?:19|20)\d{2}/.exec(get2("210", "d")[0] ?? get2("214", "d")[0] ?? "")?.[0]) || null,
        listed: /^(\d{4})(\d{2})(\d{2})/.exec(get2("100", "a")[0] ?? "")?.slice(1).join("-") ?? null,
        // jour d'entrée de la notice
        french: get2("101", "a")[0] === "fre",
        subtitle: get2("200", "e")[0] ?? "",
        pages: Number(/(\d{2,4})\s*(?:p\b|pages)/.exec(get2("215", "a")[0] ?? "")?.[1]) || null,
        age: Number(/partir de (\d{1,2}) ans/.exec(get2("333", "a").join(" "))?.[1]) || null,
        authors: authorsOf(fields),
        summary: tidySummary(get2("330", "a")[0])
      };
    })
  };
}
var house = (publisher) => publisher.replace(/\b(editions?|editeurs?|eds?)\b/g, " ").replace(/\s+/g, " ").trim();
var fetchByIsbn = (isbns) => search(isbns.map((i) => `bib.isbn any "${[i, toIsbn10(i)].filter(Boolean).join(" ")}"`).join(" or "));
var fetchVolumes = (wanted) => search(wanted.map((w) => `(bib.title all "${searchKey(w.title)}" and bib.title any "${w.numbers.join(" ")}" and bib.publisher any "${w.publisher}")`).join(" or "));
async function search(query) {
  const out = [];
  for (let start = 1; start <= MAX_RECORDS; start += PAGE) {
    const url = new URL("https://catalogue.bnf.fr/api/SRU");
    url.search = new URLSearchParams({ version: "1.2", operation: "searchRetrieve", query, recordSchema: "unimarcXchange", maximumRecords: String(PAGE), startRecord: String(start) }).toString();
    const page = await retry(async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(45e3) });
      if (!res.ok) throw new Error(`BnF ${res.status}`);
      return parseRecords(await res.text());
    });
    out.push(...page.records);
    if (start + PAGE > page.total) break;
  }
  return out;
}
async function retry(job, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await job();
    } catch (e) {
      if (i === tries) throw e;
      await new Promise((r) => setTimeout(r, 2e3 * i));
    }
  }
}

// scripts/covers-lib.ts
var BNF = "https://openapi.bnf.fr/couverture/image/image/recupererImage?couverture=1&taille=originale&largeur=60&hauteur=90&EAN=";
var INVENTAIRE = "https://inventaire.io";
var get = (url) => fetch(url, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(2e4) });
async function missingAtBnf(isbn) {
  const res = await get(BNF + isbn);
  await res.body?.cancel();
  if (res.ok) return !res.headers.get("content-type")?.startsWith("image/");
  if (res.status !== 500) throw new Error(`BnF : ${res.status}`);
  return true;
}
function webpSize(b) {
  const text = (from) => String.fromCharCode(...b.subarray(from, from + 4));
  if (b.length < 30 || text(0) !== "RIFF" || text(8) !== "WEBP") return null;
  const u16 = (i) => b[i] | b[i + 1] << 8;
  switch (text(12)) {
    case "VP8 ":
      return { width: u16(26) & 16383, height: u16(28) & 16383 };
    case "VP8X":
      return { width: 1 + (u16(24) | b[26] << 16), height: 1 + (u16(27) | b[29] << 16) };
    case "VP8L":
      return { width: 1 + (u16(21) & 16383), height: 1 + (u16(22) >> 6 | (b[24] & 15) << 10) };
    default:
      return null;
  }
}
var looksLikeCover = (size) => !!size && size.width >= 90 && size.height / size.width >= 1.25 && size.height / size.width <= 1.8;
var coverHashes = (isbns, { entities = {}, redirects = {} }) => isbns.flatMap((isbn) => {
  const cover = /^\/img\/entities\/([0-9a-f]{40})$/.exec(entities[redirects[`isbn:${isbn}`] ?? `isbn:${isbn}`]?.image?.url ?? "")?.[1];
  return cover ? [{ isbn, cover }] : [];
});
async function findCovers(isbns) {
  const items = [];
  const again = (isbn) => {
    items.push({ isbn, cover: null });
  };
  const missing = [];
  for (let i = 0; i < isbns.length; i += 10)
    await Promise.all(isbns.slice(i, i + 10).map(async (isbn) => {
      try {
        if (await missingAtBnf(isbn)) missing.push(isbn);
      } catch {
        again(isbn);
      }
    }));
  if (!missing.length) return items;
  let known;
  try {
    const res = await get(`${INVENTAIRE}/api/entities?action=by-uris&uris=${missing.map((i) => `isbn:${i}`).join("|")}`);
    if (!res.ok) throw new Error(`Inventaire : ${res.status}`);
    known = coverHashes(missing, await res.json());
  } catch (e) {
    console.error(e);
    missing.forEach(again);
    return items;
  }
  for (let i = 0; i < known.length; i += 3)
    await Promise.all(known.slice(i, i + 3).map(async ({ isbn, cover }) => {
      try {
        const res = await get(`${INVENTAIRE}/img/entities/300x450/${cover}`);
        if (!res.ok) throw new Error(`${res.status}`);
        if (looksLikeCover(webpSize(new Uint8Array(await res.arrayBuffer())))) items.push({ isbn, cover });
      } catch {
        again(isbn);
      }
    }));
  return items;
}

// scripts/endings-lib.ts
var QUERY = `SELECT DISTINCT ?fr ?volumes WHERE {
  VALUES ?type { wd:Q21198342 wd:Q8274 wd:Q747381 wd:Q74262765 }
  ?s wdt:P31 ?type; wdt:P582 ?end; wdt:P2635 ?volumes; rdfs:label ?fr.
  FILTER(lang(?fr) = "fr" && ?end < NOW()) }`;
var key = (title) => searchKey(title).replace(/ /g, "");
function endedEditions(editions, rows) {
  const totals = new Set(rows.map((r) => `${key(r.fr.value)}|${Number(r.volumes.value)}`));
  return editions.filter((e) => totals.has(`${key(e.title)}|${e.top}`)).map((e) => e.id);
}
async function findEndings(editions) {
  if (!editions.length) return [];
  const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(QUERY)}`, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(5e4) });
  if (!res.ok) throw new Error(`Wikidata : ${res.status}`);
  return endedEditions(editions, (await res.json()).results.bindings);
}

// scripts/interforum-lib.ts
var INTERFORUM = "https://interforumcanada.com";
var MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
function dayOf(text) {
  const m = /^(\d{1,2})(?:er)? (\p{L}+) (\d{4})$/u.exec(text.trim());
  const month = m ? MONTHS.indexOf(searchKey(m[2])) + 1 : 0;
  if (!m || !month) return null;
  const day = `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const date = /* @__PURE__ */ new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? day : null;
}
function parseListing(html) {
  return html.split(/<li class="product /).slice(1).flatMap((block) => {
    const isbn = toIsbn13(/data-product_sku="([^"]*)"/.exec(block)?.[1] ?? "");
    const day = dayOf(/class="bold-date">([^<]*)</.exec(block)?.[1] ?? "");
    const cents = Math.round(Number(/<bdi>.*?<\/span>\s*([\d.]+)\s*<\/bdi>/s.exec(block)?.[1] ?? 0) * 100);
    const price = cents >= 100 && cents <= 5e4 ? cents : null;
    return isbn && (day || price) ? [{ isbn, day, price }] : [];
  });
}
async function fetchListing(page) {
  const res = await fetch(`${INTERFORUM}/livre-categorie/manga/${page > 1 ? `page/${page}/` : ""}`, {
    headers: { "user-agent": "catalogue-manga/1.0" },
    signal: AbortSignal.timeout(25e3),
    redirect: "manual"
  });
  if (page > 1 && [301, 302, 404].includes(res.status)) return null;
  if (!res.ok) throw new Error(`Interforum : ${res.status}`);
  const html = await res.text(), items = parseListing(html);
  if (items.length === 0) throw new Error(`Interforum : page ${page} illisible`);
  return items;
}

// scripts/discover-lib.ts
var PUBLISHERS = [
  [/^glenat( manga| bd)?$/, "Glénat"],
  [/^pika$/, "Pika"],
  [/\bkana$/, "Kana"],
  [/^ki oon$/, "Ki-oon"],
  [/^kurokawa$/, "Kurokawa"],
  [/^(kaze|kaze manga|crunchyroll)$/, "Crunchyroll Éditions (ex-Kazé)"],
  [/^panini\b|\bpanini france$/, "Panini Manga"],
  [/^(delcourt|tonkam|delcourt tonkam|delcourt akata)$/, "Delcourt/Tonkam"],
  [/^doki doki$|^bamboo$/, "Doki-Doki"],
  [/^soleil( manga)?$/, "Soleil Manga"],
  [/^ototo$/, "Ototo"],
  [/^mangetsu$/, "Mangetsu"],
  [/^akata$/, "Akata"],
  [/^noeve( grafx)?$/, "Noeve Grafx"],
  [/^nobi nobi$/, "Nobi nobi !"],
  [/^meian$/, "Meian"],
  [/^komikku$/, "Komikku"],
  [/^ankama$/, "Ankama"],
  [/^casterman$/, "Casterman"],
  [/^kbooks$/, "Kbooks"],
  [/^le lezard noir$/, "Le Lézard noir"],
  [/^omake( manga| books)?$/, "Omake Books"]
];
function publisherName(bnf) {
  const key3 = house(bnf);
  return PUBLISHERS.find(([re]) => re.test(key3))?.[1] ?? null;
}

// scripts/releases-lib.ts
var HOUSES = { "Crunchyroll Éditions": "crunchyroll", "Delcourt/Tonkam": "delcourt tonkam", "Panini Manga": "panini", "Soleil Manga": "soleil", "Doki-Doki": "bamboo doki", "Omake Books": "omake", "Noeve Grafx": "noeve", "Le Lézard noir": "lezard", "Ki-oon": "oon", "Nobi nobi !": "nobi" };
var BNF_TITLES = { "hajime no ippo saison 6": "ippo saison 6", "toilet bound hanako kun": "toilet bound", "kaguya sama love is war": "love is war" };
var titleOf = (e) => BNF_TITLES[searchKey(e.title)] ?? searchKey(e.title);
var words = (s) => searchKey(s).split(" ").sort().join(" ");
var plain = (publisher) => publisher.replace(/ \(ex-.+\)$/, "");
var BEHIND = 3;
var AHEAD = 3;
var nextNumbers = (e) => Array.from({ length: BEHIND + AHEAD }, (_, i) => e.top - BEHIND + 1 + i).filter((n) => n > 0 && !e.with_isbn.includes(n));
var toFetch = (editions) => editions.map((e) => ({ title: titleOf(e), publisher: searchKey(HOUSES[plain(e.publisher)] ?? e.publisher), numbers: nextNumbers(e) })).filter((w) => w.numbers.length > 0);
function findReleases(records, editions, since) {
  const found = /* @__PURE__ */ new Map();
  for (const r of records) {
    if (!r.french || !r.number || !r.isbns.length || (r.year ?? 0) < since) continue;
    const publisher = plain(publisherName(r.publisher) ?? "");
    const near = editions.filter((e) => plain(e.publisher) === publisher && nextNumbers(e).includes(r.number) && (r.price === null || e.price === null || Math.abs(r.price - e.price) <= e.price * 0.35));
    const named = (name) => near.filter((e) => words(titleOf(e)) === words(name));
    const full = named(`${r.setTitle} ${r.subtitle ?? ""}`);
    const fits = full.length ? full : named(r.setTitle);
    if (fits.length !== 1) continue;
    const key3 = `${fits[0].id}|${r.number}`;
    found.set(key3, [...found.get(key3) ?? [], { edition: fits[0], record: r }]);
  }
  return [...found.values()].flatMap((hits) => {
    const gap = (h) => h.record.price === null || h.edition.price === null ? Infinity : Math.abs(h.record.price - h.edition.price);
    const [best, second] = hits.toSorted((a, b) => gap(a) - gap(b));
    if (second && gap(second) === gap(best) && second.record.isbns.join() !== best.record.isbns.join()) return [];
    const { edition, record: r } = best;
    return r.isbns.map((isbn) => ({ edition: edition.id, number: r.number, isbn, year: r.year, price: r.price, listed: r.listed }));
  });
}
function detailsOf(records, isbns) {
  return isbns.flatMap((isbn) => {
    const mine = records.filter((r) => r.isbns.includes(isbn));
    const authors = mine.find((r) => r.authors?.length)?.authors ?? null;
    const height = mine.map((r) => parseInt(r.height)).find((h) => h >= 10 && h <= 40) ?? null;
    const [pages, age] = [mine.find((r) => r.pages)?.pages ?? null, mine.find((r) => r.age)?.age ?? null];
    const summary = mine.find((r) => r.summary)?.summary ?? null;
    return authors || height || pages || age || summary ? [{ isbn, pages, height, authors, age, summary }] : [];
  });
}

// scripts/series-lib.ts
var TYPES = "VALUES ?type { wd:Q21198342 wd:Q8274 wd:Q747381 wd:Q74262765 } ?s wdt:P31 ?type.";
var [NOVEL, MANHWA] = ["Q747381", "Q74262765"];
var NAMES = `SELECT DISTINCT ?s ("name" AS ?k) ?v WHERE { ${TYPES} { ?s rdfs:label ?v } UNION { ?s skos:altLabel ?v } FILTER(lang(?v) IN ("fr", "en")) }`;
var facts = (ids) => `SELECT DISTINCT ?s ?k ?v WHERE { VALUES ?s { ${ids.map((s) => `<${s}>`).join(" ")} }
  VALUES (?p ?k) { (wdt:P31 "type") (wdt:P136 "genre") (wdt:P2360 "audience") (wdt:P50 "author") (wdt:P110 "author") (wdt:P580 "start") (wdt:P582 "end") }
  ?s ?p ?o. OPTIONAL { ?o rdfs:label ?label. FILTER(lang(?label) = "fr") }
  BIND(IF(?p = wdt:P31, STR(?o), COALESCE(?label, STR(YEAR(?o)))) AS ?v) FILTER(BOUND(?v)) }`;
var AUDIENCES = { shonen: "Shōnen", seinen: "Seinen", shojo: "Shōjo", josei: "Josei", kodomo: "Kodomo" };
var GENRES = [
  [/dark fantasy/, "Dark fantasy"],
  [/isekai/, "Isekai"],
  [/fantasy/, "Fantasy"],
  [/action/, "Action"],
  [/aventure/, "Aventure"],
  [/science fiction/, "Science-fiction"],
  [/cyberpunk/, "Cyberpunk"],
  [/post apocalyptique|fiction apocalyptique/, "Post-apocalyptique"],
  [/horreur|horror/, "Horreur"],
  [/mystere/, "Mystère"],
  [/thriller/, "Thriller"],
  [/psychologique/, "Psychologique"],
  [/sport|spokon/, "Sport"],
  [/romantique|romance/, "Romance"],
  [/comi(que|die)|comedie/, "Comédie"],
  [/drama|drame/, "Drame"],
  [/milieu scolaire/, "Vie scolaire"],
  [/histoires de vie|tranche de vie|iyashikei/, "Tranche de vie"],
  [/magical girl/, "Magical girl"],
  [/mecha/, "Mecha"],
  [/histori/, "Historique"],
  [/surnaturel/, "Surnaturel"],
  [/gourmet|cuisine/, "Cuisine"],
  [/super ?heros/, "Superhéros"]
];
var audienceOf = (labels) => {
  const found = [...new Set(labels.map((l) => AUDIENCES[searchKey(l)]).filter((a) => a !== void 0))];
  return found.length === 1 ? found[0] : null;
};
var genresOf = (labels) => {
  const found = new Set(labels.flatMap((l) => GENRES.filter(([re]) => re.test(searchKey(l))).map(([, name]) => name)));
  if (found.has("Dark fantasy") || found.has("Isekai")) found.delete("Fantasy");
  return GENRES.map(([, name]) => name).filter((name) => found.has(name)).slice(0, 4);
};
var key2 = (title) => searchKey(title).replace(/ /g, "");
var keysOf = (title) => [key2(title), key2(title.replace(/, saison \d+$/, ""))];
var sameAuthor = (a, b) => {
  const words2 = new Set(a.flatMap((n) => searchKey(n).split(" ")).filter((w) => w.length > 2));
  return b.some((n) => searchKey(n).split(" ").some((w) => words2.has(w)));
};
function matchSeries(titles, known) {
  const items = /* @__PURE__ */ new Map();
  const named = /* @__PURE__ */ new Map();
  for (const { s, k, v } of known) {
    if (k === "name") named.set(key2(v), (named.get(key2(v)) ?? /* @__PURE__ */ new Set()).add(s));
    else {
      const item = items.get(s) ?? {};
      (item[k] ??= []).push(v);
      items.set(s, item);
    }
  }
  return titles.flatMap(({ id, title, authors }) => {
    const ids = keysOf(title).map((k) => named.get(k)).find((found) => found) ?? [];
    let hits = [...ids].map((s) => items.get(s) ?? {});
    const signed = hits.filter((h) => h.author && sameAuthor(authors, h.author));
    if (signed.length) hits = signed;
    else if (authors.length) hits = hits.filter((h) => !h.author);
    const isNovel = (h) => !!h.type?.length && h.type.every((t) => t.endsWith(NOVEL));
    const comics = hits.filter((h) => !isNovel(h));
    if (comics.length) hits = comics;
    if (hits.length !== 1) return [];
    const hit = hits[0];
    const years = (k) => isNovel(hit) ? [] : (hit[k] ?? []).map(Number).filter((y) => y > 1900 && y < 2100);
    const [started, ended] = [Math.min(...years("start")), Math.max(...years("end"))];
    const row = {
      id,
      audience: audienceOf(hit.audience ?? []) ?? audienceOf(hit.genre ?? []),
      genres: genresOf(hit.genre ?? []),
      started: Number.isFinite(started) ? started : null,
      ended: Number.isFinite(ended) && ended >= (Number.isFinite(started) ? started : 0) ? ended : null,
      origin: hit.type?.some((t) => t.endsWith(MANHWA)) ? "Corée du Sud" : null
    };
    return row.audience || row.genres.length || row.started || row.ended || row.origin ? [row] : [];
  });
}
async function ask(query) {
  const res = await fetch("https://query.wikidata.org/sparql", { method: "POST", body: new URLSearchParams({ query, format: "json" }), headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(58e3) });
  if (!res.ok) throw new Error(`Wikidata : ${res.status}`);
  const { results } = await res.json();
  return results.bindings.map((b) => ({ s: b.s.value, k: b.k.value, v: b.v.value }));
}
async function findSeries(titles) {
  if (!titles.length) return [];
  const wanted = new Set(titles.flatMap((t) => keysOf(t.title)));
  const names = (await ask(NAMES)).filter((f) => wanted.has(key2(f.v)));
  const ids = [...new Set(names.map((f) => f.s))];
  return ids.length ? matchSeries(titles, names.concat(await ask(facts(ids)))) : [];
}

// supabase/functions/catalogue/source.ts
var chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
async function rpc(name, body) {
  const key3 = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key3, authorization: `Bearer ${key3}`, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`${name} : ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : await res.json();
}
async function releases() {
  const editions = await rpc("claim_editions", { wanted: 12 });
  const batches = chunks([...Map.groupBy(editions, (e) => e.title).values()], 6).map((b) => b.flat());
  const found = (await Promise.all(batches.map(async (b) => findReleases(await fetchVolumes(toFetch(b)), b, (/* @__PURE__ */ new Date()).getFullYear() - 1)))).flat();
  return found.length ? rpc("add_releases", { items: found }) : 0;
}
async function details() {
  const isbns = await rpc("claim_isbns", { wanted: 60 });
  const items = (await Promise.all(chunks(isbns, 15).map(async (c) => detailsOf(await fetchByIsbn(c), c)))).flat();
  return items.length ? rpc("save_details", { items }) : 0;
}
async function covers() {
  const items = await findCovers(await rpc("claim_covers", { wanted: 40 }));
  return items.length ? rpc("save_covers", { items }) : 0;
}
async function endings() {
  const editions = await rpc("claim_endings", {});
  try {
    const ids = await findEndings(editions);
    return ids.length ? await rpc("save_endings", { ids }) : 0;
  } catch (e) {
    await rpc("retry_endings", {});
    throw e;
  }
}
async function series() {
  const titles = await rpc("claim_series", {});
  try {
    const items = await findSeries(titles);
    return items.length ? await rpc("save_series", { items }) : 0;
  } catch (e) {
    await rpc("retry_series", {});
    throw e;
  }
}
async function quebec() {
  const page = await rpc("claim_listing", {});
  if (!page) return 0;
  const items = await fetchListing(page);
  if (!items) return rpc("restart_listing", {}).then(() => 0);
  return (await rpc("save_retail", { partner: "Interforum Canada", site: INTERFORUM, items, shop_links: false })).dates;
}
Deno.serve(async () => {
  const results = await Promise.allSettled([releases(), details(), covers(), endings(), quebec(), series()]);
  for (const r of results) if (r.status === "rejected") console.error(r.reason);
  const value = (r) => r.status === "fulfilled" ? r.value : "échec";
  const [tomes, fiches, couvertures, fins, quebecois, series_completees] = results.map(value);
  const body = { tomes, fiches, couvertures, fins, quebecois, series_completees };
  console.log(JSON.stringify(body));
  return Response.json(body, { status: results.every((r) => r.status === "fulfilled") ? 200 : 502 });
});
