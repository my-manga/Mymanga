import { toIsbn13 } from "../src/lib/isbn";
import { searchKey } from "../src/lib/text";

/** Deux librairies du Québec, lues par ISBN une fois par semaine. On ne garde que l'ISBN, la date et le prix. */
export type ShopItem = { isbn: string; day: string | null; precision: "day" | "month" | null; price: number | null };
export type Shop = { name: string; site: string; read(isbn: string): Promise<ShopItem | null> };

/** Le site refuse la lecture : on arrête, on ne contourne pas. */
export class Blocked extends Error {}

const MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

/** « Février 2027 » -> le mois, « 19 octobre 2026 » -> le jour. Le reste n'est pas deviné. */
export function parseWhen(text: string): Pick<ShopItem, "day" | "precision"> {
  const m = /^(?:(\d{1,2})(?:er)? )?(\p{L}+) (\d{4})$/u.exec(text.trim());
  const month = m ? MONTHS.indexOf(searchKey(m[2]!)) + 1 : 0;
  if (!m || !month) return { day: null, precision: null };
  const day = `${m[3]}-${String(month).padStart(2, "0")}-${(m[1] ?? "1").padStart(2, "0")}`;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(day)) return { day: null, precision: null };
  return { day, precision: m[1] ? "day" : "month" };
}

const cents = (raw: string | undefined) => {
  const n = Math.round(Number(raw?.replace(",", ".") ?? 0) * 100);
  return n >= 100 && n <= 50_000 ? n : null;
};

async function get(url: string, redirect: RequestRedirect = "follow"): Promise<Response> {
  const res = await fetch(url, { headers: { "user-agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(20_000), redirect });
  if ([401, 403, 429].includes(res.status)) throw new Blocked(`réponse ${res.status}`);
  if (res.status >= 400) throw new Error(`${new URL(url).host} : ${res.status}`);
  return res;
}
const pause = () => new Promise((done) => setTimeout(done, 2_000));

export function parseArchambault(html: string, isbn: string, price: string | undefined): ShopItem | null {
  const cell = (name: string) => new RegExp(`<td>\\s*${name}\\s*</td>\\s*<td>\\s*([^<]*?)\\s*</td>`).exec(html)?.[1] ?? "";
  if (toIsbn13(cell("ISBN")) !== isbn) return null; // la recherche a donné un autre livre
  return { isbn, ...parseWhen(cell("Date de parution")), price: cents(price) };
}

export const ARCHAMBAULT: Shop = {
  name: "Archambault", site: "https://www.archambault.ca",
  async read(isbn) {
    const res = await get(`${this.site}/search/suggest.json?q=${isbn}&resources%5Btype%5D=product`);
    const found = await res.json().catch(() => { throw new Blocked("la recherche ne répond plus comme prévu"); }) as { resources?: { results?: { products?: { handle: string; price: string }[] } } };
    const product = found.resources?.results?.products?.[0];
    if (!product) return null;
    await pause();
    return parseArchambault(await (await get(`${this.site}/products/${encodeURIComponent(product.handle)}`)).text(), isbn, product.price);
  },
};

/** Un jour à venir n'est pas gardé : cette librairie ne sert qu'à dater ce qui est sorti. La base le compare ensuite au mois d'Archambault. */
export function parsePortage(html: string, isbn: string, today: string): ShopItem | null {
  const field = (name: string) => new RegExp(`<div>${name} :</div>\\s*([^<]*?)\\s*</div>`).exec(html)?.[1] ?? "";
  if (toIsbn13(field("ISBN")) !== isbn) return null;
  const when = parseWhen(field("Date de parution"));
  const out = when.precision === "day" && when.day! <= today;
  return { isbn, day: out ? when.day : null, precision: out ? "day" : null, price: cents(/data-prix="([\d.,]+)"/.exec(html)?.[1]) };
}

export const PORTAGE: Shop = {
  name: "Librairie du Portage", site: "https://www.librairieduportage.com",
  async read(isbn) {
    // Un seul résultat : le site renvoie à sa fiche. Aucun : il montre la page de recherche.
    const res = await get(`${this.site}/produits/?filtre-isbn=${isbn}`, "manual");
    const to = res.headers.get("location");
    if (!to) return null;
    const url = new URL(to, this.site);
    if (url.origin !== this.site || !url.pathname.startsWith("/produits/fiche/")) throw new Blocked("la recherche mène ailleurs");
    await pause();
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" });
    return parsePortage(await (await get(url.href)).text(), isbn, today);
  },
};

export const SHOPS = [ARCHAMBAULT, PORTAGE];

/** Un livre après l'autre. S'arrête au premier refus, et rend ce qui a été lu avant. */
export async function readShop(shop: Shop, isbns: string[]): Promise<{ items: ShopItem[]; blocked: string | null; failed: number }> {
  const items: ShopItem[] = [];
  let failed = 0;
  for (const [i, isbn] of isbns.entries()) {
    try {
      if (i > 0) await pause();
      const item = await shop.read(isbn);
      if (item && (item.day || item.price)) items.push(item);
    } catch (e) {
      if (e instanceof Blocked) return { items, blocked: e.message, failed };
      console.error(shop.name, isbn, (e as Error).message);
      failed++;
    }
  }
  return { items, blocked: null, failed };
}
