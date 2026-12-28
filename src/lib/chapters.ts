/**
 * Chapitres vendus à l'unité sur Kobo, rangés dans leur tome.
 * Les bornes sont celles des tomes japonais, reprises telles quelles en français. N'ajoute que des bornes vérifiées :
 * un mauvais tome fait acheter le mauvais chapitre. Un tome pas encore au catalogue peut déjà être inscrit,
 * ses chapitres passent sur sa fiche dès qu'il y entre.
 */
type Serial = {
  /** Titre de la série chez Kobo : il sert à la recherche. */
  kobo: string;
  tomes: Record<number, readonly [first: number, last: number]>;
  /** Dernier chapitre vu en vente. Les plus récents restent accessibles par la recherche. */
  last: number;
};

const SERIALS: Record<string, Serial> = {
  "One Piece": {
    kobo: "One Piece édition originale",
    tomes: {
      101: [1016, 1025], 102: [1026, 1035], 103: [1036, 1046], 104: [1047, 1055], 105: [1056, 1065], 106: [1066, 1076],
      107: [1077, 1088], 108: [1089, 1100], 109: [1101, 1110], 110: [1111, 1121], 111: [1122, 1133], 112: [1134, 1144],
      113: [1145, 1155], 114: [1156, 1166], 115: [1167, 1179], 116: [1180, 1190],
    },
    last: 1196, // vu en vente en décembre 2026
  },
};

/** Les autres éditions (couleur, intégrale) ne découpent pas les chapitres pareil. */
const serial = (series: string, edition: string) => edition === "Simple" ? SERIALS[series] : undefined;
const run = (first: number, last: number) => Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);

export type Chapters = { kobo: string; tome: number | null; numbers: number[] };

export function chaptersOf(series: string, edition: string, tome: number | null): Chapters | null {
  const found = serial(series, edition);
  const range = found && tome !== null ? found.tomes[tome] : undefined;
  return found && range ? { kobo: found.kobo, tome, numbers: run(range[0], Math.min(range[1], found.last)) } : null;
}

/** Ce qui se lit déjà au chapitre, mais pas encore en tome : `latest` est le dernier tome du catalogue. */
export function chaptersAhead(series: string, edition: string, latest: number): Chapters[] {
  const found = serial(series, edition);
  if (!found) return [];
  const tomes = Object.entries(found.tomes).map(([n, range]) => ({ n: Number(n), range }));
  const loose = Math.max(...tomes.map((t) => t.range[1])) + 1;
  return [
    ...tomes.filter((t) => t.n > latest).map((t) => ({ kobo: found.kobo, tome: t.n, numbers: run(t.range[0], Math.min(t.range[1], found.last)) })),
    { kobo: found.kobo, tome: null, numbers: run(loose, found.last) },
  ].filter((c) => c.numbers.length > 0);
}

/**
 * Début du lien fourni par Rakuten Advertising, jusqu'à « murl= » compris.
 * Sans lui, les liens marchent, mais sans redevance.
 */
export function koboPrefix(env: Record<string, string | undefined> = process.env): string | null {
  const prefix = env.KOBO_AFFILIATE_LINK?.trim();
  if (!prefix) return null;
  if (!/^https:\/\/click\.linksynergy\.com\/\S+[?&]murl=$/.test(prefix)) throw new Error("KOBO_AFFILIATE_LINK doit commencer par https://click.linksynergy.com/ et finir par « murl= ».");
  return prefix;
}

/** Une recherche plutôt qu'une fiche : les adresses de Kobo portent parfois un suffixe imprévisible (« -1 »). */
export function koboUrl(query: string, prefix = koboPrefix()): string {
  const url = `https://www.kobo.com/ca/fr/search?query=${encodeURIComponent(query)}`;
  return prefix ? prefix + encodeURIComponent(url) : url;
}
