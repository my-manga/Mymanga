export type QcDateStatus = "confirmed" | "announced" | "month" | "estimated" | "unknown";

/** Une estimation n'est jamais présentée comme une date sûre. */
export function describeQcDate(date: string | null, status: QcDateStatus): string {
  if (!date || status === "unknown") return "Date au Québec inconnue";
  const d = new Date(`${date}T12:00:00Z`);
  const month = d.toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  const day = d.toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  if (status === "month") return `${month}, jour à préciser`;
  if (status === "estimated") return `vers ${month}, estimation`;
  return status === "announced" ? `${day}, à confirmer` : day;
}
