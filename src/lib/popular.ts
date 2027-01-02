import type { Card } from "./suggest";

export type Popularity = { series_id: number; views: number; until: string };
export type Row = { name: string; field: "type" | "genre"; cards: Card[] };
export type Popular = { top: Card[]; types: Row[]; genres: Row[]; others: string[]; until: string };

const TYPES = ["Shōnen", "Seinen", "Shōjo"];
/** Des genres qui se ressemblent peu, du plus attendu au plus pointu : « Action » répéterait le haut du classement. */
const GENRES = ["Romance", "Horreur", "Sport", "Science-fiction", "Comédie", "Fantasy", "Mystère", "Drame", "Historique", "Tranche de vie"];
const TOP = 15;
const ROW = 12;
const ENOUGH = 4; // en bas de ça, une rangée a l'air vide

/**
 * Les séries par nombre de consultations. Une série n'apparaît qu'une fois par page, dans la première rangée où elle entre :
 * sinon One Piece ouvrirait le classement, les shōnen et l'aventure.
 */
export function popular(cards: Card[], views: Popularity[], genres = GENRES.length): Popular | null {
  const count = new Map(views.map((v) => [v.series_id, v.views]));
  const ranked = cards.filter((c) => count.get(c.series_id) && c.volume_id !== null)
    .toSorted((a, b) => count.get(b.series_id)! - count.get(a.series_id)! || a.series_id - b.series_id);
  if (ranked.length < TOP) return null;
  const top = ranked.slice(0, TOP), shown = new Set(top);
  const row = (field: Row["field"], name: string, fits: (c: Card) => boolean): Row => {
    const found = ranked.filter((c) => !shown.has(c) && fits(c)).slice(0, ROW);
    if (found.length < ENOUGH) return { name, field, cards: [] };
    found.forEach((c) => shown.add(c));
    return { name, field, cards: found };
  };
  const full = (r: Row) => r.cards.length > 0;
  const types = TYPES.map((t) => row("type", t, (c) => c.audience === t)).filter(full);
  const rows = GENRES.slice(0, genres).map((g) => row("genre", g, (c) => c.genres.includes(g))).filter(full);
  const others = [...new Set(cards.flatMap((c) => c.genres))].sort((a, b) => a.localeCompare(b, "fr"));
  return { top, types, genres: rows, others, until: views.reduce((min, v) => (v.until < min ? v.until : min), views[0]!.until) };
}
