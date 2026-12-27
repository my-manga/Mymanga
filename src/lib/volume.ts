type Sibling = { id: number; number: number | null; owned: boolean };

/** Tome d'avant, d'après, et un ruban de voisins qui commence juste avant le tome ouvert. */
export function neighbours<T extends Sibling>(series: T[], id: number, before = 1, size = 10) {
  const at = series.findIndex((s) => s.id === id);
  const start = Math.max(0, Math.min(at - before, series.length - 5));
  return { previous: series[at - 1], next: series[at + 1], ribbon: series.slice(start, start + size) };
}

/** Où en est ce tome dans la collection, dit comme une prochaine étape plutôt que comme un manque. */
export function standing({ volume, series, visitor, upcoming }: { volume: { id: number; number: number | null; copy?: { lent_to: string | null }[] }; series: Sibling[]; visitor: boolean; upcoming: boolean }): string {
  if (visitor) return "Tu l'as dans ta bibliothèque?";
  if (volume.copy?.length) return volume.copy.every((c) => c.lent_to) ? `Prêté à ${volume.copy[0]!.lent_to}` : "Dans ta collection";
  if (upcoming) return "Il s'en vient";
  const missing = series.filter((s) => !s.owned && s.number !== null);
  if (!series.some((s) => s.owned)) return missing[0]?.id === volume.id ? "Commence la série ici" : "Pas encore dans ta collection";
  if (missing.length === 1) return "C'est le seul qui te manque";
  if (missing[0]?.id === volume.id) return "C'est le prochain de ta série";
  return `Un des ${missing.length} tomes qui te manquent`;
}
