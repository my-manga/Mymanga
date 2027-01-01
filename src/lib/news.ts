import { describeQcDate, formatDay, type QcDateStatus } from "./dates";

export type News = { volume_id: number; title: string; edition_name: string; number: number | null; label: string | null; kind: "sorti" | "date" | "paru"; qc_date: string | null; qc_date_status: QcDateStatus };

/** La même phrase dans la page des alertes et dans les notifications. */
export function newsOf({ kind, qc_date, qc_date_status }: Pick<News, "kind" | "qc_date" | "qc_date_status">) {
  if (kind === "paru") return "Paru en français, date au Québec inconnue";
  if (kind === "date") return `Arrive au Québec : ${describeQcDate(qc_date, qc_date_status)}`;
  if (qc_date_status === "month") return `Prévu au Québec en ${describeQcDate(qc_date, "month")}, jour exact inconnu`;
  return qc_date_status === "announced" ? `Annoncé au Québec pour le ${formatDay(qc_date!)}` : `Sorti au Québec le ${formatDay(qc_date!)}`;
}
