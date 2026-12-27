/** « En cours » seulement si un tome est paru récemment : une série arrêtée sans annonce ne doit pas passer pour active. */
export function statusLabel(status: string, lastYear: number | null, ended: number | null, thisYear: number, volumes = 2): string {
  if (status === "finished") return "Terminée";
  if (status === "cancelled") return "Abandonnée";
  if (status === "paused") return "En pause";
  if (!lastYear) return ended ? "Terminée à l'origine" : "En cours";
  if (lastYear >= thisYear - 1) return "En cours";
  if (volumes === 1) return "Un seul tome paru";
  return ended ? "Terminée à l'origine" : `Aucun nouveau tome depuis ${lastYear}`;
}

/** « Depuis 2018 », « 1997 à 2002 », « 2006 ». */
export const span = (from: number | null, to: number | null, open = false) =>
  !from ? null : open ? `Depuis ${from}` : !to || to === from ? String(from) : `${from} à ${to}`;

/** « Les envies de Marie », « Les envies d'Alex ». */
export const wishesOf = (name: string) => `Les envies ${/^[aeiouyàâäéèêëîïôöùûü]/i.test(name) ? "d'" : "de "}${name}`;
