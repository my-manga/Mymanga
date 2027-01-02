import { createClient } from "@supabase/supabase-js";
import { hostedCover } from "@/lib/covers";
import { pickBooks, type Book } from "@/lib/pick-cover";
import { supabaseEnv } from "@/lib/supabase/env";

const SIZES: Record<string, string> = { petite: "largeur=240&hauteur=360", grande: "largeur=600&hauteur=900" };
const INVENTAIRE: Record<string, string> = { petite: "300x450", grande: "600x900" };
const OPEN_LIBRARY: Record<string, string> = { petite: "M", grande: "L" };
const BNF = "https://openapi.bnf.fr/couverture/image/image/recupererImage";
const DAY = 86_400;
/** Image vide : la couverture dessinée par la page reste visible dessous, sans script ni icône brisée. */
const EMPTY = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="3"/>';

const reply = (body: BodyInit, type: string, seconds: number) => new Response(body, {
  headers: { "Content-Type": type, "Cache-Control": `public, max-age=${Math.min(seconds, 7 * DAY)}, s-maxage=${seconds}` },
});

/**
 * Secours pour un tome sans fichier dans public/couvertures : tout nouveau, ou illustré par Inventaire ou Open Library, qu'on ne copie pas.
 * L'image est prise à la source et gardée par le CDN seulement : chaque « force-cache » compterait dans les écritures gratuites de Vercel.
 * On passe par ici pour ne pas donner aux sources l'adresse des visiteurs ni ce qu'ils collectionnent.
 */
export async function GET(_: Request, { params }: { params: Promise<{ taille: string; tome: string }> }) {
  const { taille, tome } = await params;
  const size = Object.hasOwn(SIZES, taille) ? SIZES[taille] : undefined;
  if (!size || !/^(v\d{1,15}|\d{1,15})(-\d{1,15}){0,3}$/.test(tome)) return new Response(null, { status: 404 });
  const ids = tome.split("-");
  const version = ids[0]!.startsWith("v") ? ids.shift()!.slice(1) : null;
  const here = (file: string) => new Response(null, { status: 307, headers: { Location: file, "Cache-Control": `public, max-age=${DAY}, s-maxage=${DAY}` } });
  const large = taille === "grande";
  const files = [...(version ? [`v${version}`] : []), ...ids].map((key) => hostedCover(key, large));
  if (files[0]) return here(files[0]);
  const spare = files.find((file) => file !== null);
  if (spare) ids.length = files.indexOf(spare) - (version ? 1 : 0); // les tomes d'avant, seulement
  const { url, key } = supabaseEnv();
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) } });
  const [{ data, error }, special] = await Promise.all([
    supabase.from("volume_isbn").select("isbn13, volume_id, published_year, cover_hash, cover_id").in("volume_id", ids.map(Number)).limit(50),
    supabase.from("variant").select("id, isbn13").or(`id.eq.${version ?? 0}${ids.length ? `,volume_id.in.(${ids})` : ""}`).not("isbn13", "is", null),
  ]);
  if (error ?? special.error) return spare ? here(spare) : reply(EMPTY, "image/svg+xml", 300);

  const collectors = new Set(special.data!.map((x) => x.isbn13 as string));
  const books = ids.flatMap((id) => pickBooks((data as Book[]).filter((b) => String(b.volume_id) === id), collectors));
  const own = special.data!.find((x) => String(x.id) === version)?.isbn13;
  let failed = false;
  const deadline = AbortSignal.timeout(8000); // pour tous les essais ensemble
  // Une adresse chez Inventaire veut dire que la BnF n'a pas l'image : inutile de la lui redemander.
  const sources = [
    ...(own ? [`${BNF}?EAN=${own}&couverture=1&taille=originale&${size}`] : []),
    ...books.filter((b) => !b.cover_hash).slice(0, 6).map((b) => `${BNF}?EAN=${b.isbn13}&couverture=1&taille=originale&${size}`),
    ...books.filter((b) => b.cover_hash).slice(0, 2).map((b) => `https://inventaire.io/img/entities/${INVENTAIRE[taille]}/${b.cover_hash}`),
    ...books.filter((b) => b.cover_id).slice(0, 2).map((b) => `https://covers.openlibrary.org/b/id/${b.cover_id}-${OPEN_LIBRARY[taille]}.jpg`),
  ];
  for (const source of sources) {
    try {
      const res = await fetch(source, { signal: deadline, cache: "no-store" });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && /^image\/(jpeg|png|webp)/.test(type)) return reply(await res.arrayBuffer(), type, 90 * DAY);
      // La BnF répond 500 quand la notice n'a pas d'image : on essaie la source suivante.
      if (!res.ok && !source.startsWith(BNF)) failed = true;
    } catch { failed = true; if (deadline.aborted) break; }
  }
  return spare ? here(spare) : reply(EMPTY, "image/svg+xml", failed ? 300 : DAY / 24);
}
