import { readShop, SHOPS } from "../../../scripts/shops-lib";

/** Appelée par pg_cron le lundi : dates et prix du Québec, deux ISBN à la fois. N'accepte aucune donnée; la base limite chaque ISBN à une lecture par semaine. */
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: () => Promise<Response>): void };

async function rpc<T>(name: string, body: object): Promise<T> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} : ${res.status} ${await res.text()}`);
  return (res.status === 204 ? null : await res.json()) as T;
}

Deno.serve(async () => {
  try {
    const { isbns, stopped } = await rpc<{ isbns: string[]; stopped: string[] }>("claim_shop_isbns", {});
    const report: Record<string, unknown> = { lus: isbns.length };
    // Archambault d'abord : son mois sert à vérifier le jour donné par l'autre.
    for (const shop of SHOPS.filter((s) => isbns.length && !stopped.includes(s.name))) {
      const { items, blocked, failed } = await readShop(shop, isbns);
      const saved = items.length ? await rpc<object>("save_shop", { partner: shop.name, site: shop.site, items }) : {};
      if (blocked) {
        console.error("lecture arrêtée", shop.name, blocked);
        await rpc("stop_shop", { shop: shop.name, reason: blocked });
      }
      report[shop.name] = { ...saved, ...(failed && { échecs: failed }), ...(blocked && { arrêt: blocked }) };
    }
    console.log(JSON.stringify(report));
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ ok: false }, { status: 502 });
  }
});
