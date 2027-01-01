import { createClient } from "@supabase/supabase-js";
import { HOSTED_COVERS, HOSTED_VOLUMES, PROMO_COVERS } from "@/lib/hosted-covers";
import { supabaseEnv } from "@/lib/supabase/env";

const SIZES: Record<string, string> = { petite: "largeur=240&hauteur=360", grande: "largeur=600&hauteur=900" };
const INVENTAIRE: Record<string, string> = { petite: "300x450", grande: "600x900" };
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
 * Sans image à la BnF, celle d'Inventaire (inventaire.io) est servie de la même façon.
 * Puis celle d'Open Library. Quelques tomes absents des trois ont leur image dans public/couvertures.
 * On passe par ici pour ne pas donner aux sources l'adresse des visiteurs ni ce qu'ils collectionnent.
 */
export async function GET(_: Request, { params }: { params: Promise<{ taille: string; tome: string }> }) {
  const { taille, tome } = await params;
  const size = Object.hasOwn(SIZES, taille) ? SIZES[taille] : undefined;
  if (!size || !/^(v\d{1,15}|\d{1,15})(-\d{1,15}){0,3}$/.test(tome)) return new Response(null, { status: 404 });
  const ids = tome.split("-");
  const version = ids[0]!.startsWith("v") ? ids.shift()!.slice(1) : null;
  const here = (file: string) => new Response(null, { status: 307, headers: { Location: `/couvertures/${file}.webp`, "Cache-Control": `public, max-age=${DAY}, s-maxage=${DAY}` } });
  if (!version && HOSTED_VOLUMES.has(ids[0]!)) return here(`tome-${ids[0]}`);
  const { url, key } = supabaseEnv();
  const connect = (lookup: RequestInit) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, ...lookup }) } });
  const isbns = (from: ReturnType<typeof connect>) => from.from("volume_isbn").select("isbn13, volume_id, cover_hash, cover_id").in("volume_id", ids).order("published_year", { ascending: false, nullsFirst: false }).limit(12);
  const supabase = connect(kept(1 / 8));
  const [first, special] = await Promise.all([
    isbns(supabase),
    // La couverture d'un collector ne passe pas pour celle du tome, et l'inverse.
    supabase.from("variant").select("id, isbn13").or(`id.eq.${version ?? 0}${ids.length ? `,volume_id.in.(${ids})` : ""}`).not("isbn13", "is", null),
  ]);
  let { data, error } = first;
  // Un tome sans ISBN vient peut-être d'en recevoir un : on relit la base sans la copie gardée.
  if (data && data.length < 12 && ids.some((id) => !data!.some((b) => String(b.volume_id) === id))) ({ data, error } = await isbns(connect({ cache: "no-store" })));
  if (error ?? special.error) return reply(EMPTY, "image/svg+xml", 300);

  let failed = false;
  const deadline = AbortSignal.timeout(8000); // pour tous les essais ensemble
  const collectors = new Set(special.data!.map((x) => x.isbn13));
  const clean = data!.filter((b) => !PROMO_COVERS.has(b.isbn13));
  const books = (clean.length ? clean : data!).toSorted((a, b) => ids.indexOf(String(a.volume_id)) - ids.indexOf(String(b.volume_id)) || Number(collectors.has(a.isbn13)) - Number(collectors.has(b.isbn13)));
  const own = special.data!.find((x) => String(x.id) === version)?.isbn13;
  // Le premier tome demandé passe avant les autres : son image hébergée ici évite de chercher ailleurs.
  const hosted = books.find((b) => b.volume_id === books[0]?.volume_id && HOSTED_COVERS.has(b.isbn13));
  if (hosted && !own) return here(hosted.isbn13);
  // Une adresse chez Inventaire veut dire que la BnF n'a pas l'image : inutile de la lui redemander.
  const sources = [
    ...(own ? [`${BNF}?EAN=${own}&couverture=1&taille=originale&${size}`] : []),
    ...books.filter((b) => !b.cover_hash).slice(0, 6).map((b) => `${BNF}?EAN=${b.isbn13}&couverture=1&taille=originale&${size}`),
    ...books.filter((b) => b.cover_hash).slice(0, 2).map((b) => `https://inventaire.io/img/entities/${INVENTAIRE[taille]}/${b.cover_hash}`),
    ...books.filter((b) => b.cover_id).slice(0, 2).map((b) => `https://covers.openlibrary.org/b/id/${b.cover_id}-${OPEN_LIBRARY[taille]}.jpg`),
  ];
  for (const source of sources) {
    try {
      const res = await fetch(source, { signal: deadline, ...kept(90) });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && /^image\/(jpeg|png|webp)/.test(type)) return reply(await res.arrayBuffer(), type, 90 * DAY);
      // La BnF répond 500 quand la notice n'a pas d'image : on essaie la source suivante.
      if (!res.ok && !source.startsWith(BNF)) failed = true;
    } catch { failed = true; if (deadline.aborted) break; }
  }
  return reply(EMPTY, "image/svg+xml", failed ? 300 : DAY / 24);
}
