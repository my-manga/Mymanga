/** Consultations de l'article de Wikipédia en français, par des humains, sur douze mois complets. Données CC0. */
const API = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/fr.wikipedia/all-access/user";

/** Douze mois complets : une saison d'anime ou un film ne décide pas seul du rang. */
export function period(today: string): { from: string; to: string } {
  const end = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const start = new Date(end);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  end.setUTCDate(0);
  const text = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
  return { from: text(start), to: text(end) };
}

/** Sans coordonnées dans l'en-tête, Wikimedia permet 10 requêtes par minute : https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits */
export const PAUSE = 8_000;

/** « wait » : secondes à attendre avant de redemander, quand on nous le dit. Un article jamais consulté vaut 0. */
export async function viewsOf(article: string, today: string): Promise<{ views: number } | { wait: number }> {
  const { from, to } = period(today);
  const res = await fetch(`${API}/${encodeURIComponent(article.replaceAll(" ", "_"))}/monthly/${from}/${to}`, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 404) return { views: 0 };
  if (res.status === 429 || res.status === 503) return { wait: Number(res.headers.get("retry-after")) || 60 };
  if (!res.ok) throw new Error(`Wikimedia : ${res.status}`);
  return { views: ((await res.json()) as { items: { views: number }[] }).items.reduce((n, m) => n + m.views, 0) };
}

/**
 * Articles que Wikidata ne permet pas de trouver seul, lus un à un. Un article peut couvrir toute l'œuvre, anime et roman compris.
 * Exclus : ceux d'un film, d'un jeu ou d'un homonyme, qui mesureraient autre chose que la série.
 */
export const ARTICLES: Record<string, string> = {
  "Air Gear": "Air Gear", "Bakemonogatari": "Bakemonogatari", "Bleach": "Bleach (manga)", "Dofus": "Dofus (manfra)", "Dr Slump": "Dr Slump", "Dragon Ball": "Dragon Ball", "Dragon Ball Super": "Dragon Ball Super",
  "Eden": "Eden: It's a Endless World ! (manga)", "Enfer & Paradis": "Enfer et Paradis", "Eureka Seven": "Eureka Seven", "Neon Genesis Evangelion": "Neon Genesis Evangelion", "Fate/Zero": "Fate/Zero", "Gangsta": "Gangsta.",
  "Ghost in the shell": "Ghost in the Shell", "Goblin Slayer": "Goblin Slayer", "Hanako": "Toilet-Bound Hanako-kun", "Hoshin": "Hoshin - L'Investiture des Dieux", "How not to summon a demon lord": "How Not to Summon a Demon Lord",
  "Kill la Kill": "Kill la Kill", "King's Game": "King's Game", "Les carnets de l'apothicaire": "Les Carnets de l'Apothicaire", "Moi quand je me réincarne en slime": "Moi, quand je me réincarne en Slime", "Mushoku Tensei": "Mushoku Tensei",
  "No Game No Life": "No Game No Life", "One-Punch Man": "One Punch Man", "Overlord": "Overlord (light novel)", "Père & Fils": "Père et Fils (manga)", "Radiant": "Radiant (bande dessinée)", "Roji !": "Roji !", "Shangri-la Frontier": "Shangri-La Frontier",
  "Solo Leveling": "Solo Leveling", "Spice & Wolf": "Spice and Wolf", "Spriggan": "Spriggan", "Sun-Ken Rock": "Sun-Ken Rock", "Sword Art Online - Aincrad": "Sword Art Online", "The Beginning After the End": "The Beginning After the End",
  "The Gamer": "The Gamer", "The Rising of the Shield Hero": "The Rising of the Shield Hero", "Trigun": "Trigun", "Trinity Blood": "Trinity Blood", "Wind Breaker": "Wind Breaker (manga)", "Yamada-kun & the 7 witches": "Yamada-kun and the Seven Witches",
  "Yu-Gi-Oh !": "Yu-Gi-Oh!", "Zetman": "Zetman (manga)",
};

/** Un article ne classe qu'une série, la première : sans ça, les six saisons de Hajime no Ippo prendraient six places. */
export function pair(titles: { id: number; title: string }[], found: { id: number; article: string }[]): { id: number; article: string }[] {
  const auto = new Map(found.map((f) => [f.id, f.article]));
  const taken = new Set<string>();
  return titles.toSorted((a, b) => a.id - b.id).flatMap(({ id, title }) => {
    const article = ARTICLES[title] ?? auto.get(id);
    if (!article || taken.has(article)) return [];
    taken.add(article);
    return [{ id, article }];
  });
}
