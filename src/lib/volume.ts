type Sibling = { id: number; number: number | null; owned: boolean; upcoming?: boolean; ordered?: boolean };

/** Tome d'avant, d'après, et un ruban de voisins qui commence juste avant le tome ouvert. */
export function neighbours<T extends Sibling>(series: T[], id: number, before = 1, size = 10) {
  const at = series.findIndex((s) => s.id === id);
  const start = Math.max(0, Math.min(at - before, series.length - 5));
  return { previous: series[at - 1], next: series[at + 1], ribbon: series.slice(start, start + size) };
}

/** Les numéros qui manquent vraiment à une série : ni possédés, ni à venir, ni commandés. */
export const gapsOf = (s: { numbers: number[]; owned: number[]; upcoming: number[]; ordered: number[] }) => {
  const skip = new Set([...s.owned, ...s.upcoming, ...s.ordered]);
  return s.numbers.filter((n) => !skip.has(n));
};

/** Les tomes qu'on peut déjà acheter : un tome à venir ou commandé ne manque pas. */
export const lacking = <T extends Sibling>(series: T[]) => series.filter((s) => !s.owned && !s.upcoming && !s.ordered && s.number !== null);

/** Où en est ce tome dans la collection, dit comme une prochaine étape plutôt que comme un manque. */
export function standing({ volume, series, visitor, upcoming, ordered = false }: { volume: { id: number; number: number | null; copy?: { lent_to: string | null }[] }; series: Sibling[]; visitor: boolean; upcoming: boolean; ordered?: boolean }): string {
  if (visitor) return "Tu l'as dans ta bibliothèque?";
  if (volume.copy?.length) return volume.copy.every((c) => c.lent_to) ? `Prêté à ${volume.copy[0]!.lent_to}` : "Dans ta collection";
  if (ordered) return "Tu l'as déjà commandé";
  if (upcoming) return "Il s'en vient";
  const missing = lacking(series);
  if (!series.some((s) => s.owned)) return missing[0]?.id === volume.id ? "Commence la série ici" : "Pas encore dans ta collection";
  if (missing.length === 1) return "C'est le seul qui te manque";
  if (missing[0]?.id === volume.id) return "C'est le prochain de ta série";
  return `Un des ${missing.length} tomes qui te manquent`;
}
