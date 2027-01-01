export type QcDateStatus = "confirmed" | "announced" | "month" | "estimated" | "mine" | "unknown";

/** Une estimation n'est jamais présentée comme une date sûre. */
export function describeQcDate(date: string | null, status: QcDateStatus): string {
  if (!date || status === "unknown") return "Date au Québec inconnue";
  const d = new Date(`${date}T12:00:00Z`);
  const month = d.toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  const day = d.toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/^1 /, "1er ");
  if (status === "month") return month;
  if (status === "estimated") return `vers ${month}, estimation`;
  if (status === "mine") return `${day}, ta date`;
  return status === "announced" ? `${day}, à confirmer` : day;
}

/** Le rythme d'une série ne donne qu'une fourchette : le mois prévu, celui d'avant et celui d'après. */
export function describeExpected(date: string, today = todayInQuebec()): string {
  const shift = (day: string, months: number) => { const d = new Date(`${day.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + months); return d; };
  const name = (d: Date, year = true) => d.toLocaleDateString("fr-CA", { month: "long", ...(year && { year: "numeric" }), timeZone: "UTC" });
  const from = shift(date, -1), to = shift(date, 1), now = shift(today, 0);
  if (from <= now) return `d'ici la fin ${/^[ao]/.test(name(to)) ? "d'" : "de "}${name(to)}, estimation`;
  return `entre ${name(from, from.getUTCFullYear() !== to.getUTCFullYear())} et ${name(to)}, estimation`;
}

/** « 2026-12-25 » -> « 25 décembre 2026 ». */
export const formatDay = (day: string) => describeQcDate(day, "confirmed");

export type Printing = { published_year: number | null; french_on: string | null; french_precision: "day" | "month" | null };

/** Sortie en France du premier tirage : le jour, le mois ou l'année, selon ce qu'on sait vraiment. */
export function frenchRelease(printings: Printing[]): string | null {
  const years = printings.flatMap((p) => p.published_year ?? []);
  const first = years.length ? Math.min(...years) : null;
  // La date d'une réimpression n'est pas celle de la sortie.
  const known = printings.filter((p) => p.french_on && (first === null || Number(p.french_on.slice(0, 4)) <= first))
    .toSorted((a, b) => a.french_on!.localeCompare(b.french_on!))[0];
  if (!known) return first === null ? null : String(first);
  return describeQcDate(known.french_on, known.french_precision === "month" ? "month" : "confirmed");
}

/** Date du jour à l'heure du Québec, peu importe où roule le serveur. */
export const todayInQuebec = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" });

/** « 2026-12-25 » -> « Décembre 2026 ». */
export const monthOf = (day: string) => {
  const name = new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  return name[0]!.toUpperCase() + name.slice(1);
};

/** Un prix relevé il y a plus de 60 jours n'est plus montré. */
export const isRecent = (at?: string | null, now = Date.now()) => !!at && now - Date.parse(at) < 60 * 86_400_000;
