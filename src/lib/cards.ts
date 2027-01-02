import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { authorsOf } from "./authors";
import type { EditionCard } from "./filter";
import type { Card } from "./suggest";
import { supabaseEnv } from "./supabase/env";
import { searchKey } from "./text";

const PAGE = 1000; // maximum par réponse chez Supabase
const DAY = 86_400;

function connect() {
  const { url, key } = supabaseEnv();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) } });
}

/**
 * Le catalogue est le même pour tout le monde : préparé une fois par jour et gardé en un seul morceau, pas une réponse de la base à la fois.
 * Chaque tranche de 8 Ko gardée par Vercel compte pour une écriture, et chaque relecture aussi, du côté des lectures : le serveur en garde donc une copie une heure.
 */
function daily<T>(name: string, prepare: () => Promise<T>): () => Promise<T> {
  const stored = unstable_cache(prepare, [name], { revalidate: DAY });
  let copy: { value: Promise<T>; until: number } | null = null;
  return () => {
    if (!copy || copy.until < Date.now()) {
      const value = stored();
      copy = { value, until: Date.now() + 3_600_000 };
      value.catch(() => { copy = null; });
    }
    return copy.value;
  };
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

export const loadCards = daily("fiches-1", async (): Promise<Card[]> => {
  const supabase = connect();
  const cards = await everything<Card>((a, b) => supabase.from("series_card").select("*").order("series_id").range(a, b));
  return cards.map((c) => ({ ...c, authors: authorsOf(c.title, c.authors) }));
});

type Row = { id: number; name: string; status: string; publisher: { name: string }; series: { id: number; title: string; search_key: string; aliases: string[]; audience: string | null; genres: string[]; origin: string | null; ended: number | null }; volume: { count: number }[]; cover: { id: number }[] };

/** Toutes les éditions, par titre. Un nouveau tome y paraît le lendemain au plus tard; sa fiche et la collection, elles, lisent toujours la base. */
export const loadEditions = daily("editions-1", async (): Promise<EditionCard[]> => {
  const supabase = connect();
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
});
