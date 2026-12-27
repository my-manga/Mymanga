import { createClient } from "@supabase/supabase-js";
import type { Card } from "./suggest";
import { supabaseEnv } from "./supabase/env";

const PAGE = 1000; // maximum par réponse chez Supabase

/** Le catalogue change peu : relu une fois par jour pour tout le monde, pas à chaque visite. */
export async function loadCards(): Promise<Card[]> {
  const { url, key } = supabaseEnv();
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: "force-cache", next: { revalidate: 86_400 } }) } });
  const cards: Card[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("series_card").select("*").order("series_id").range(from, from + PAGE - 1);
    if (error) throw error;
    cards.push(...(data as Card[]));
    if (data.length < PAGE) return cards;
  }
}
