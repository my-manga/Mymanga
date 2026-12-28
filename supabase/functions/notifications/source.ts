import { messageOf, newKeys, send, type Keys, type Push } from "../../../src/lib/push";

/** Appelée par pg_cron chaque heure, et par le site juste après une activation. N'accepte aucune donnée : la base réserve chaque envoi une seule fois. */
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: () => Promise<Response>): void };

const SITE = Deno.env.get("SITE_URL") ?? "https://mymanga-qc.vercel.app";

async function rpc<T>(name: string, body: object): Promise<T> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} : ${res.status} ${await res.text()}`);
  return (res.status === 204 ? null : await res.json()) as T;
}

async function keysOf(): Promise<Keys> {
  const kept = await rpc<Keys | null>("push_keys", {});
  if (kept) return kept;
  const fresh = await newKeys();
  return rpc<Keys>("push_keys", { new_public: fresh.public, new_private: fresh.private });
}

Deno.serve(async () => {
  try {
    const keys = await keysOf();
    const total = { reçu: 0, parti: 0, échec: 0 };
    await Promise.all((await rpc<Push[]>("claim_pushes", {})).map(async ({ user_id, devices, items }) => {
      const results = await Promise.all(devices.map((d) => send(d, messageOf(items), keys, SITE)));
      results.forEach((r) => total[r]++);
      const gone = devices.filter((_, i) => results[i] === "parti").map((d) => d.endpoint);
      if (gone.length) await rpc("drop_devices", { endpoints: gone });
      if (items.length && results.includes("échec") && !results.includes("reçu")) await rpc("retry_pushes", { target: user_id, volumes: items.map((i) => i.volume_id) });
    }));
    console.log(JSON.stringify(total));
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ ok: false }, { status: 502 });
  }
});
