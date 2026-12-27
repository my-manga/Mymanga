const checkDigit = (first12: string) =>
  (10 - ([...first12].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10;

/** Accepte un ISBN-13 ou un ancien ISBN-10, avec ou sans tirets. Renvoie l'ISBN-13, ou null. */
export function toIsbn13(raw: string): string | null {
  const s = raw.replace(/[-\s]/g, "").toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) return checkDigit(s.slice(0, 12)) === Number(s[12]) ? s : null;
  if (!/^\d{9}[\dX]$/.test(s)) return null;
  const sum = [...s].reduce((n, c, i) => n + (c === "X" ? 10 : Number(c)) * (10 - i), 0);
  if (sum % 11) return null;
  const body = `978${s.slice(0, 9)}`;
  return body + checkDigit(body);
}

/** L'ancien ISBN à 10 chiffres d'un livre en 978, ou null : la BnF classe encore ainsi les livres d'avant 2007. */
export function toIsbn10(isbn13: string): string | null {
  if (!isbn13.startsWith("978")) return null;
  const body = isbn13.slice(3, 12);
  const check = (11 - ([...body].reduce((n, c, i) => n + Number(c) * (10 - i), 0) % 11)) % 11;
  return body + (check === 10 ? "X" : check);
}
