/** Couvertures absentes de la BnF, cherchées chez Open Library. On ne garde que leur numéro : l'image reste chez eux, comme ils le demandent. */
export type Found = { isbn: string; cover: number | null };

const BNF = "https://openapi.bnf.fr/couverture/image/image/recupererImage?couverture=1&taille=originale&largeur=60&hauteur=90&EAN=";
const get = (url: string) => fetch(url, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(20_000) });

/** La BnF répond 500 quand elle n'a pas d'image. Tout autre refus est une panne. */
async function missingAtBnf(isbn: string): Promise<boolean> {
  const res = await get(BNF + isbn);
  await res.body?.cancel();
  if (res.ok) return !res.headers.get("content-type")?.startsWith("image/");
  if (res.status !== 500) throw new Error(`BnF : ${res.status}`);
  return true;
}

/** Un livre est plus haut que large : on écarte les logos et les photos de travers. */
export const looksLikeCover = ({ width, height }: { width?: number | null; height?: number | null }) =>
  !!width && !!height && width >= 180 && height / width >= 1.25 && height / width <= 1.8;

export const coverIds = (books: Record<string, { thumbnail_url?: string }>) =>
  Object.entries(books).flatMap(([key, book]) => {
    const id = /\/b\/id\/(\d+)-/.exec(book.thumbnail_url ?? "")?.[1];
    return id ? [{ isbn: key.replace("ISBN:", ""), cover: Number(id) }] : [];
  });

/** Rend les couvertures trouvées, et sans numéro les ISBN à réessayer parce qu'une source était en panne. */
export async function findCovers(isbns: string[]): Promise<Found[]> {
  const retry: Found[] = [];
  const again = (isbn: string) => { retry.push({ isbn, cover: null }); };
  const missing: string[] = [];
  for (let i = 0; i < isbns.length; i += 10)
    await Promise.all(isbns.slice(i, i + 10).map(async (isbn) => { try { if (await missingAtBnf(isbn)) missing.push(isbn); } catch { again(isbn); } }));
  if (!missing.length) return retry;

  let known: { isbn: string; cover: number }[];
  try {
    const res = await get(`https://openlibrary.org/api/books?format=json&jscmd=viewapi&bibkeys=${missing.map((i) => `ISBN:${i}`).join(",")}`);
    if (!res.ok) throw new Error(`Open Library : ${res.status}`);
    known = coverIds(await res.json());
  } catch (e) {
    console.error(e);
    missing.forEach(again);
    return retry;
  }
  const found = await Promise.all(known.map(async ({ isbn, cover }): Promise<Found[]> => {
    try {
      const res = await get(`https://covers.openlibrary.org/b/id/${cover}.json`);
      if (!res.ok) throw new Error(`${res.status}`);
      return looksLikeCover(await res.json()) ? [{ isbn, cover }] : [];
    } catch { return [{ isbn, cover: null }]; }
  }));
  return [...retry, ...found.flat()];
}
