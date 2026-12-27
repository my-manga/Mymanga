export type QcDateStatus = "confirmed" | "announced" | "month" | "estimated" | "mine" | "unknown";

/** Une estimation n'est jamais présentée comme une date sûre. */
export function describeQcDate(date: string | null, status: QcDateStatus): string {
  if (!date || status === "unknown") return "Date au Québec inconnue";
  const d = new Date(`${date}T12:00:00Z`);
  const month = d.toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  const day = d.toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  if (status === "month") return month;
  if (status === "estimated") return `vers ${month}, estimation`;
  if (status === "mine") return `${day}, ta date`;
  return status === "announced" ? `${day}, à confirmer` : day;
}

/** « 2026-12-25 » -> « 25 décembre 2026 ». */
export const formatDay = (day: string) => describeQcDate(day, "confirmed");

/** Date du jour à l'heure du Québec, peu importe où roule le serveur. */
export const todayInQuebec = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" });

/** « 2026-12-25 » -> « Décembre 2026 ». */
export const monthOf = (day: string) => {
  const name = new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  return name[0]!.toUpperCase() + name.slice(1);
};
