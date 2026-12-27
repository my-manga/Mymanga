import { fetchByIsbn, fetchVolumes } from "../../../scripts/bnf-lib";
import { detailsOf, findReleases, toFetch, type Known } from "../../../scripts/releases-lib";

/** Appelée par pg_cron : cherche les nouveaux tomes à la BnF et complète les fiches. Sans danger si on l'appelle à la main. */
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: () => Promise<Response>): void };

const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function rpc<T>(name: string, body: object): Promise<T> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} : ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

async function releases(): Promise<number> {
  const editions = await rpc<Known[]>("claim_editions", { wanted: 12 });
  // Deux éditions d'une même série restent dans le même lot, pour ne pas confondre leurs tomes.
  const batches = chunks([...Map.groupBy(editions, (e) => e.title).values()], 6).map((b) => b.flat());
  const found = (await Promise.all(batches.map(async (b) => findReleases(await fetchVolumes(toFetch(b)), b, new Date().getFullYear() - 1)))).flat();
  return found.length ? rpc<number>("add_releases", { items: found }) : 0;
}

async function details(): Promise<number> {
  const isbns = await rpc<string[]>("claim_isbns", { wanted: 45 });
  const items = (await Promise.all(chunks(isbns, 15).map(async (c) => detailsOf(await fetchByIsbn(c), c)))).flat();
  return items.length ? rpc<number>("save_details", { items }) : 0;
}

Deno.serve(async () => {
  const [tomes, fiches] = await Promise.allSettled([releases(), details()]);
  for (const r of [tomes, fiches]) if (r.status === "rejected") console.error(r.reason);
  const value = (r: PromiseSettledResult<number>) => (r.status === "fulfilled" ? r.value : "échec");
  const body = { tomes: value(tomes), fiches: value(fiches) };
  console.log(JSON.stringify(body));
  return Response.json(body, { status: tomes.status === "fulfilled" && fiches.status === "fulfilled" ? 200 : 502 });
});
