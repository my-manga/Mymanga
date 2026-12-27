import { toIsbn13 } from "../src/lib/isbn";
import { searchKey } from "../src/lib/text";
import type { RetailItem } from "./retail-lib";

/** Interforum Canada distribue au Québec Kurokawa, Ki-oon et Kbooks, entre autres. Ses listes publiques donnent l'ISBN, la date et le prix. */
export const INTERFORUM = "https://interforumcanada.com";
const MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

/** « 04 Décembre 2026 » -> « 2026-12-04 ». */
function dayOf(text: string): string | null {
  const m = /^(\d{1,2})(?:er)? (\p{L}+) (\d{4})$/u.exec(text.trim());
  const month = m ? MONTHS.indexOf(searchKey(m[2]!)) + 1 : 0;
  if (!m || !month) return null;
  const day = `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? day : null;
}

/** Une page de la liste. Ce qui ne se lit pas est laissé de côté, jamais deviné. */
export function parseListing(html: string): RetailItem[] {
  return html.split(/<li class="product /).slice(1).flatMap((block) => {
    const isbn = toIsbn13(/data-product_sku="([^"]*)"/.exec(block)?.[1] ?? "");
    const day = dayOf(/class="bold-date">([^<]*)</.exec(block)?.[1] ?? "");
    const cents = Math.round(Number(/<bdi>.*?<\/span>\s*([\d.]+)\s*<\/bdi>/s.exec(block)?.[1] ?? 0) * 100);
    const price = cents >= 100 && cents <= 50_000 ? cents : null;
    return isbn && (day || price) ? [{ isbn, day, price }] : [];
  });
}

/** Null après la dernière page. */
export async function fetchListing(page: number): Promise<RetailItem[] | null> {
  const res = await fetch(`${INTERFORUM}/livre-categorie/manga/${page > 1 ? `page/${page}/` : ""}`, {
    headers: { "user-agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(25_000), redirect: "manual",
  });
  if (page > 1 && [301, 302, 404].includes(res.status)) return null; // passé la fin, le site renvoie au début
  if (!res.ok) throw new Error(`Interforum : ${res.status}`);
  const html = await res.text(), items = parseListing(html);
  if (items.length === 0) throw new Error(`Interforum : page ${page} illisible`); // le site a changé, il faut le savoir
  return items;
}
