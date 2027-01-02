import { PROMO_COVERS } from "./promo-covers";

export type Book = { isbn13: string; volume_id: number; published_year: number | null; cover_hash: string | null; cover_id: number | null };

/** Les livres d'un même tome, dans l'ordre où leur couverture est essayée : le plus récent d'abord, un collector en dernier, jamais un tirage promotionnel s'il y en a un autre. */
export function pickBooks<T extends Pick<Book, "isbn13" | "published_year">>(books: T[], collectors: ReadonlySet<string>): T[] {
  const clean = books.filter((b) => !PROMO_COVERS.has(b.isbn13));
  return (clean.length ? clean : books).toSorted((a, b) =>
    Number(collectors.has(a.isbn13)) - Number(collectors.has(b.isbn13)) || (b.published_year ?? 0) - (a.published_year ?? 0) || a.isbn13.localeCompare(b.isbn13));
}
