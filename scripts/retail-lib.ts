import { readCsv } from "../src/lib/csv";
import { toIsbn13 } from "../src/lib/isbn";
import { searchKey } from "../src/lib/text";
import { parseDate, parsePrice, type Db } from "./import-lib";

export type RetailItem = { isbn: string; day: string | null; price: number | null };

const COLUMNS = {
  isbn: ["isbn", "isbn13", "isbn 13", "ean", "ean13", "gtin", "code barres"],
  day: ["date", "date de parution", "parution", "date de sortie", "sortie", "date de mise en vente", "mise en vente", "release date"],
  price: ["prix", "prix cad", "prix ca", "prix de vente", "prix detail", "pdsf", "price"],
};

/** AAAA-MM-JJ, AAAAMMJJ ou JJ/MM/AAAA. */
function dayOf(raw: string): string | null {
  const text = raw.trim().replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3").replace(/^(\d{2})[/-](\d{2})[/-](\d{4})$/, "$3-$2-$1").slice(0, 10);
  const date = parseDate(text);
  return date?.precision === "day" ? date.on : null; // un mois seul n'est pas une date de sortie
}

/** Fichier d'une librairie partenaire. Une ligne illisible est comptée, jamais devinée. */
export function parseRetail(text: string): { items: RetailItem[]; skipped: number } {
  const rows = readCsv(text, []);
  const headers = Object.keys(rows[0] ?? {});
  const column = (names: string[]) => names.map((n) => headers.find((h) => searchKey(h) === n)).find(Boolean);
  const [isbn, day, price] = [column(COLUMNS.isbn), column(COLUMNS.day), column(COLUMNS.price)];
  if (!isbn || (!day && !price)) throw new Error(`Colonnes attendues : ISBN, et une date ou un prix. Reçues : ${headers.join(", ") || "aucune"}.`);
  const items = rows.flatMap((r) => {
    const code = toIsbn13(r[isbn] ?? "");
    const cents = price ? parsePrice(r[price] ?? "") : null;
    const item = { isbn: code ?? "", day: day ? dayOf(r[day] ?? "") : null, price: cents && cents >= 100 && cents <= 50_000 ? cents : null };
    return code && (item.day || item.price) ? [item] : [];
  });
  return { items, skipped: rows.length - items.length };
}

export async function saveRetail(db: Db, items: RetailItem[]) {
  return (await db.query("select save_retail('leslibraires.ca', 'https://www.leslibraires.ca', $1) as r", [JSON.stringify(items)])).rows[0]!.r as { dates: number; prix: number; inconnus: number };
}
