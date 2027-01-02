import { createClient } from "@supabase/supabase-js";
import { authorsOf } from "./authors";
import type { EditionCard } from "./filter";
import type { Popularity } from "./popular";
import type { Card } from "./suggest";
import { supabaseEnv } from "./supabase/env";
import { searchKey } from "./text";

const PAGE = 1000; // maximum par réponse chez Supabase
const DAY = 86_400;

/** Le catalogue est le même pour tout le monde : relu de temps en temps, pas à chaque visite. */
function connect(seconds: number) {
  const { url, key } = supabaseEnv();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: "force-cache", next: { revalidate: seconds } }) } });
}

async function everything<T>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as T[]));
    if ((data as T[]).length < PAGE) return rows;
  }
}

export async function loadCards(): Promise<Card[]> {
  const supabase = connect(DAY);
  const cards = await everything<Card>((a, b) => supabase.from("series_card").select("*").order("series_id").range(a, b));
  return cards.map((c) => ({ ...c, authors: authorsOf(c.title, c.authors) }));
}

export async function loadPopularity(): Promise<Popularity[]> {
  const rows = await everything<Popularity>((a, b) => connect(DAY).from("series_popularity").select("series_id, views, until").order("series_id").range(a, b));
  // En aperçu, avant le premier chargement de la table, des consultations relevées à la main. Jamais en production.
  if (rows.length || process.env.VERCEL_ENV === "production") return rows;
  const { until, views } = (await import("@/data/popularite-apercu.json")).default;
  return views.map(([series_id, views]) => ({ series_id: series_id!, views: views!, until }));
}

type Row = { id: number; name: string; status: string; publisher: { name: string }; series: { id: number; title: string; search_key: string; aliases: string[]; audience: string | null; genres: string[]; origin: string | null; ended: number | null }; volume: { count: number }[]; cover: { id: number }[] };

/** Toutes les éditions, par titre. Un nouveau tome y paraît dans l'heure. */
export async function loadEditions(): Promise<EditionCard[]> {
  const supabase = connect(DAY / 24);
  const [rows, years, cards] = await Promise.all([
    everything<Row>((a, b) => supabase.from("edition").select("id, name, status, publisher(name), series!inner(id, title, search_key, aliases, audience, genres, origin, ended), volume(count), cover:volume(id)")
      .order("number", { referencedTable: "cover", ascending: false, nullsFirst: false }).limit(3, { referencedTable: "cover" }).order("id").range(a, b)),
    everything<{ edition_id: number; last_year: number | null }>((a, b) => supabase.from("edition_story").select("edition_id, last_year").order("edition_id").range(a, b)),
    loadCards(),
  ]);
  const last = new Map(years.map((y) => [y.edition_id, y.last_year]));
  const authors = new Map(cards.map((c) => [c.series_id, c.authors]));
  return rows.map(({ id, name, status, publisher, series: s, volume, cover }) => ({
    id, name, status, publisher: publisher.name, series_id: s.id, title: s.title, keys: `${s.search_key} ${(s.aliases ?? []).map(searchKey).join(" ")}`,
    audience: s.audience, genres: s.genres, origin: s.origin, ended: s.ended, last_year: last.get(id) ?? null,
    volumes: volume[0]?.count ?? 0, covers: cover.map((v) => v.id), authors: authors.get(s.id) ?? [],
  })).sort((a, b) => a.title.localeCompare(b.title, "fr", { numeric: true }) || a.id - b.id);
}
