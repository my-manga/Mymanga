import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";

const SIZES: Record<string, string> = { petite: "largeur=240&hauteur=360", grande: "largeur=600&hauteur=900" };
const OPEN_LIBRARY: Record<string, string> = { petite: "M", grande: "L" };
const BNF = "https://openapi.bnf.fr/couverture/image/image/recupererImage";
const DAY = 86_400;
/** Le CDN se vide à chaque déploiement, pas ce cache-ci : ni la base ni la BnF ne sont relancées pour rien. */
const kept = (days: number): RequestInit => ({ cache: "force-cache", next: { revalidate: days * DAY } });
/** Image vide : la couverture dessinée par la page reste visible dessous, sans script ni icône brisée. */
const EMPTY = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="3"/>';

const reply = (body: BodyInit, type: string, seconds: number) => new Response(body, {
  headers: { "Content-Type": type, "Cache-Control": `public, max-age=${Math.min(seconds, 7 * DAY)}, s-maxage=${seconds}` },
});

/**
 * Couverture d'un tome du catalogue (ou du premier de trois tomes qui en a une), prise à la BnF (Licence Ouverte) et gardée par le CDN.
 * On passe par ici pour ne pas donner à la BnF l'adresse des visiteurs ni ce qu'ils collectionnent.
 * Sans image à la BnF, on renvoie vers celle d'Open Library, qui demande que ses images soient chargées chez elle.
 */
export async function GET(_: Request, { params }: { params: Promise<{ taille: string; tome: string }> }) {
  const { taille, tome } = await params;
  const size = Object.hasOwn(SIZES, taille) ? SIZES[taille] : undefined;
  if (!size || !/^\d{1,15}(-\d{1,15}){0,2}$/.test(tome)) return new Response(null, { status: 404 });
  const ids = tome.split("-");
  const { url, key } = supabaseEnv();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, ...kept(1) }) } })
    .from("volume_isbn").select("volume_id, isbn13, cover_id").in("volume_id", ids).order("published_year", { ascending: false, nullsFirst: false }).limit(12);
  if (error) return reply(EMPTY, "image/svg+xml", 300);

  let failed = false;
  const deadline = AbortSignal.timeout(8000); // pour tous les essais ensemble
  const books = data.toSorted((a, b) => ids.indexOf(String(a.volume_id)) - ids.indexOf(String(b.volume_id)));
  // Un numéro Open Library veut dire que la BnF n'a pas l'image : inutile de la lui redemander.
  for (const { isbn13 } of books.filter((b) => b.cover_id === null).slice(0, 6)) {
    try {
      const res = await fetch(`${BNF}?EAN=${isbn13}&couverture=1&taille=originale&${size}`, { signal: deadline, ...kept(90) });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && /^image\/(jpeg|png|webp)/.test(type)) return reply(await res.arrayBuffer(), type, 90 * DAY);
      // La BnF répond 500 quand la notice n'a pas d'image : on essaie l'ISBN suivant.
    } catch { failed = true; break; }
  }
  const cover = books.find((b) => b.cover_id !== null)?.cover_id;
  if (cover) return new Response(null, { status: 302, headers: {
    Location: `https://covers.openlibrary.org/b/id/${cover}-${OPEN_LIBRARY[taille]}.jpg`,
    "Cache-Control": `public, max-age=${failed ? 300 : DAY}, s-maxage=${failed ? 300 : 7 * DAY}`,
  } });
  return reply(EMPTY, "image/svg+xml", failed ? 300 : DAY);
}
