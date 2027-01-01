import { nameKey } from "./authors";

export type Card = { series_id: number; title: string; audience: string | null; genres: string[]; editions: number[]; edition_id: number; volumes: number; volume_id: number | null; isbn13: string | null; authors: string[] };
export type Match = { card: Card; score: number; shared: string[]; author: string | null };
export type Suggestion = Match & { because: Card };

/** Un genre rare rapproche plus que « Action », que presque tout le monde a. */
function rarity(cards: Card[]) {
  const count = new Map<string, number>();
  for (const c of cards) for (const g of c.genres) count.set(g, (count.get(g) ?? 0) + 1);
  return (g: string) => Math.log(1 + cards.length / (count.get(g) ?? 1));
}
const sum = (genres: string[], weight: (g: string) => number) => genres.reduce((n, g) => n + weight(g), 0);

function compare(a: Card, b: Card, weight: (g: string) => number): Match {
  const shared = a.genres.filter((g) => b.genres.includes(g)).toSorted((x, y) => weight(y) - weight(x));
  const all = sum([...new Set([...a.genres, ...b.genres])], weight);
  const mine = new Set(a.authors.map(nameKey));
  const author = b.authors.find((n) => mine.has(nameKey(n))) ?? null;
  const close = all ? sum(shared, weight) / all : 0;
  // Le même public seul ne rapproche rien : la moitié du catalogue est shōnen.
  const score = close || author ? close * 0.7 + (author ? 0.4 : 0) + (a.audience && a.audience === b.audience ? 0.2 : 0) : 0;
  return { card: b, score, shared, author };
}

/** On ne propose pas une suite à qui n'a pas lu le début. */
const startsHere = (c: Card) => c.volume_id !== null && !/, saison ([2-9]|\d\d)$/.test(c.title);

/** Une longue série connue passe devant à égalité, sans plus. */
const size = (c: Card) => Math.min(c.volumes, 20) / 400;

export function similar(cards: Card[], seriesId: number, max = 6): Match[] {
  const from = cards.find((c) => c.series_id === seriesId);
  if (!from) return [];
  const weight = rarity(cards);
  return cards.filter((c) => c !== from && startsHere(c)).map((c) => compare(from, c, weight)).filter((m) => m.score >= 0.3)
    .toSorted((a, b) => b.score + size(b.card) - a.score - size(a.card) || a.card.series_id - b.card.series_id).slice(0, max);
}

/** Séries proches par les genres seulement : celles du même auteur ont leur section. */
export const inSameSpirit = (cards: Card[], seriesId: number, max = 6) => similar(cards, seriesId, max * 3).filter((m) => !m.author).slice(0, max);

/** Les autres séries des mêmes auteurs : d'abord celles qu'ils ont faites ensemble, puis les plus longues. */
export function byAuthors(cards: Card[], seriesId: number): Match[] {
  const from = cards.find((c) => c.series_id === seriesId);
  if (!from) return [];
  const keys = new Set(from.authors.map(nameKey));
  return cards.filter((c) => c !== from && startsHere(c)).map((c) => {
    const common = c.authors.filter((a) => keys.has(nameKey(a)));
    return { card: c, score: common.length, shared: [], author: common[0] ?? null };
  }).filter((m) => m.score).toSorted((a, b) => b.score - a.score || b.card.volumes - a.card.volumes || a.card.series_id - b.card.series_id);
}

/** Ce que je suis, et à quel point j'aime : mes étoiles d'abord, sinon le nombre de tomes que j'ai. */
export type Taste = { edition_id: number; owned: number; stars: number | null };
const liking = ({ owned, stars }: Taste) => (stars === null ? (owned >= 3 ? 1 : 0.8) : stars < 2.5 ? 0 : 0.4 + stars / 5);

export function suggest(cards: Card[], tastes: Taste[], hidden: number[], max = 12): Suggestion[] {
  const weight = rarity(cards);
  const seriesOf = new Map(cards.flatMap((c) => c.editions.map((e) => [e, c] as const)));
  const mine = new Map<Card, number>();
  for (const t of tastes) {
    const card = seriesOf.get(t.edition_id);
    if (card) mine.set(card, Math.max(mine.get(card) ?? 0, liking(t)));
  }
  const loved = [...mine].filter(([, like]) => like > 0);
  const skip = new Set(hidden);
  const ranked = cards.filter((c) => !mine.has(c) && !skip.has(c.series_id) && startsHere(c)).flatMap((c) => {
    const all = loved.map(([from, like]) => ({ ...compare(from, c, weight), like, because: from })).map((m) => ({ ...m, score: m.score * m.like })).toSorted((a, b) => b.score - a.score);
    const best = all[0];
    if (!best || best.score < 0.3) return [];
    // Proche de plusieurs de mes séries : un meilleur pari que proche d'une seule.
    const taste = all.slice(0, 5).reduce((n, m) => n + m.score, 0) / 5;
    return [{ ...best, score: best.score + taste * 0.5 + size(c) }];
  }).toSorted((a, b) => b.score - a.score || a.card.series_id - b.card.series_id);
  const used = new Map<Card, number>();
  // Deux suggestions par série que j'ai, pas plus : la liste doit ouvrir des portes.
  return ranked.filter((s) => { const n = used.get(s.because) ?? 0; used.set(s.because, n + 1); return n < 2; }).slice(0, max);
}

/** « Même auteur que Monster » ou « Proche de Berserk : dark fantasy, action ». */
export const reasonOf = ({ because, shared, author }: Suggestion) =>
  author ? `${author}, comme pour ${because.title}` : `Proche de ${because.title} : ${shared.slice(0, 3).join(", ").toLowerCase()}`;
