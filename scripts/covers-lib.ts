/** Couvertures absentes de la BnF, cherchées chez Inventaire (inventaire.io, catalogue libre et associatif). On garde seulement l'adresse de l'image. */
export type Found = { isbn: string; cover: string | null };

const BNF = "https://openapi.bnf.fr/couverture/image/image/recupererImage?couverture=1&taille=originale&largeur=60&hauteur=90&EAN=";
const INVENTAIRE = "https://inventaire.io";
const get = (url: string) => fetch(url, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(20_000) });

/** La BnF répond 500 quand elle n'a pas d'image. Tout autre refus est une panne. */
async function missingAtBnf(isbn: string): Promise<boolean> {
  const res = await get(BNF + isbn);
  await res.body?.cancel();
  if (res.ok) return !res.headers.get("content-type")?.startsWith("image/");
  if (res.status !== 500) throw new Error(`BnF : ${res.status}`);
  return true;
}

/** Largeur et hauteur lues dans l'en-tête d'une image WebP. */
export function webpSize(b: Uint8Array): { width: number; height: number } | null {
  const text = (from: number) => String.fromCharCode(...b.subarray(from, from + 4));
  if (b.length < 30 || text(0) !== "RIFF" || text(8) !== "WEBP") return null;
  const u16 = (i: number) => b[i]! | (b[i + 1]! << 8);
  switch (text(12)) {
    case "VP8 ": return { width: u16(26) & 0x3fff, height: u16(28) & 0x3fff };
    case "VP8X": return { width: 1 + (u16(24) | (b[26]! << 16)), height: 1 + (u16(27) | (b[29]! << 16)) };
    case "VP8L": return { width: 1 + (u16(21) & 0x3fff), height: 1 + ((u16(22) >> 6) | ((b[24]! & 0x0f) << 10)) };
    default: return null;
  }
}

/** Un livre est plus haut que large : on écarte les logos et les images de travers. */
export const looksLikeCover = (size: { width: number; height: number } | null) =>
  !!size && size.width >= 120 && size.height / size.width >= 1.25 && size.height / size.width <= 1.8;

type Answer = { entities?: Record<string, { image?: { url?: string } }>; redirects?: Record<string, string> };
export const coverHashes = (isbns: string[], { entities = {}, redirects = {} }: Answer) =>
  isbns.flatMap((isbn) => {
    const cover = /^\/img\/entities\/([0-9a-f]{40})$/.exec(entities[redirects[`isbn:${isbn}`] ?? `isbn:${isbn}`]?.image?.url ?? "")?.[1];
    return cover ? [{ isbn, cover }] : [];
  });

/** Rend les couvertures trouvées, et sans adresse les ISBN à réessayer parce qu'une source était en panne. */
export async function findCovers(isbns: string[]): Promise<Found[]> {
  const items: Found[] = [];
  const again = (isbn: string) => { items.push({ isbn, cover: null }); };
  const missing: string[] = [];
  for (let i = 0; i < isbns.length; i += 10)
    await Promise.all(isbns.slice(i, i + 10).map(async (isbn) => { try { if (await missingAtBnf(isbn)) missing.push(isbn); } catch { again(isbn); } }));
  if (!missing.length) return items;

  let known: { isbn: string; cover: string }[];
  try {
    const res = await get(`${INVENTAIRE}/api/entities?action=by-uris&uris=${missing.map((i) => `isbn:${i}`).join("|")}`);
    if (!res.ok) throw new Error(`Inventaire : ${res.status}`);
    known = coverHashes(missing, await res.json());
  } catch (e) {
    console.error(e);
    missing.forEach(again);
    return items;
  }
  // Trois à la fois : c'est une petite association.
  for (let i = 0; i < known.length; i += 3)
    await Promise.all(known.slice(i, i + 3).map(async ({ isbn, cover }) => {
      try {
        const res = await get(`${INVENTAIRE}/img/entities/300x450/${cover}`);
        if (!res.ok) throw new Error(`${res.status}`);
        if (looksLikeCover(webpSize(new Uint8Array(await res.arrayBuffer())))) items.push({ isbn, cover });
      } catch { again(isbn); }
    }));
  return items;
}
