import { fetchByIsbn, fetchVolumes } from "../../../scripts/bnf-lib";
import { findCovers, type Found } from "../../../scripts/covers-lib";
import { findEndings, type Ongoing } from "../../../scripts/endings-lib";
import { fetchListing, INTERFORUM } from "../../../scripts/interforum-lib";
import { detailsOf, findReleases, toFetch, type Known } from "../../../scripts/releases-lib";
import { findSeries, type Title } from "../../../scripts/series-lib";

/** Appelée par pg_cron : cherche les nouveaux tomes à la BnF, complète les fiches, trouve les couvertures manquantes, lit les dates et les prix du Québec repère les séries terminées et complète leur fiche. Sans danger si on l'appelle à la main. */
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: () => Promise<Response>): void };

const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function rpc<T>(name: string, body: object): Promise<T> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} : ${res.status} ${await res.text()}`);
  return (res.status === 204 ? null : await res.json()) as T;
}

async function releases(): Promise<number> {
  const editions = await rpc<Known[]>("claim_editions", { wanted: 12 });
  // Deux éditions d'une même série restent dans le même lot, pour ne pas confondre leurs tomes.
  const batches = chunks([...Map.groupBy(editions, (e) => e.title).values()], 6).map((b) => b.flat());
  const found = (await Promise.all(batches.map(async (b) => findReleases(await fetchVolumes(toFetch(b)), b, new Date().getFullYear() - 1)))).flat();
  return found.length ? rpc<number>("add_releases", { items: found }) : 0;
}

async function details(): Promise<number> {
  const isbns = await rpc<string[]>("claim_isbns", { wanted: 60 });
  const items = (await Promise.all(chunks(isbns, 15).map(async (c) => detailsOf(await fetchByIsbn(c), c)))).flat();
  return items.length ? rpc<number>("save_details", { items }) : 0;
}

async function covers(): Promise<number> {
  const items: Found[] = await findCovers(await rpc<string[]>("claim_covers", { wanted: 40 }));
  return items.length ? rpc<number>("save_covers", { items }) : 0;
}

async function endings(): Promise<number> {
  const editions = await rpc<Ongoing[]>("claim_endings", {});
  try {
    const ids = await findEndings(editions);
    return ids.length ? await rpc<number>("save_endings", { ids }) : 0;
  } catch (e) {
    await rpc("retry_endings", {});
    throw e;
  }
}

async function series(): Promise<number> {
  const titles = await rpc<Title[]>("claim_series", {}); // une fois par semaine
  try {
    const items = await findSeries(titles);
    return items.length ? await rpc<number>("save_series", { items }) : 0;
  } catch (e) {
    await rpc("retry_series", {});
    throw e;
  }
}

async function quebec(): Promise<number> {
  const page = await rpc<number | null>("claim_listing", {});
  if (!page) return 0; // une page aux deux heures
  const items = await fetchListing(page);
  if (!items) return rpc<null>("restart_listing", {}).then(() => 0);
  return (await rpc<{ dates: number }>("save_retail", { partner: "Interforum Canada", site: INTERFORUM, items, shop_links: false })).dates;
}

Deno.serve(async () => {
  const results = await Promise.allSettled([releases(), details(), covers(), endings(), quebec(), series()]);
  for (const r of results) if (r.status === "rejected") console.error(r.reason);
  const value = (r: PromiseSettledResult<number>) => (r.status === "fulfilled" ? r.value : "échec");
  const [tomes, fiches, couvertures, fins, quebecois, series_completees] = results.map(value);
  const body = { tomes, fiches, couvertures, fins, quebecois, series_completees };
  console.log(JSON.stringify(body));
  return Response.json(body, { status: results.every((r) => r.status === "fulfilled") ? 200 : 502 });
});
