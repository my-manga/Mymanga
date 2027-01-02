import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { siteUrl } from "@/lib/site";
import { supabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic"; // sinon une base en panne bloquerait un déploiement
const PAGE = 1000; // maximum par réponse chez Supabase

/** Les pages d'édition mènent à chaque tome. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = siteUrl();
  if (!site) return [];
  const { url, key } = supabaseEnv();
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const ids: number[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("edition").select("id").order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    ids.push(...data.map((e) => e.id as number));
    if (data.length < PAGE) break;
  }
  return ["", "/catalogue", "/populaires", "/nouveautes", "/a-venir", "/application", ...ids.map((id) => `/edition/${id}`)].map((path) => ({ url: `${site}${path}` }));
}
