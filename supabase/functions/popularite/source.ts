import { PAUSE, viewsOf } from "../../../scripts/popularity-lib";

/** Appelée par pg_cron au début du mois : cinq articles à la fois, au rythme permis par Wikimedia. N'accepte aucune donnée; un mois déjà compté n'est pas relu. */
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
    const due = await rpc<{ series_id: number; article: string }[]>("due_popularity", { most: 5 });
    const items: { series_id: number; views: number }[] = [];
    for (const [i, { series_id, article }] of due.entries()) {
      if (i) await new Promise((next) => setTimeout(next, PAUSE));
      const answer = await viewsOf(article, new Date().toISOString().slice(0, 10));
      if ("wait" in answer) break; // on reprendra au prochain passage
      items.push({ series_id, views: answer.views });
    }
    if (items.length) await rpc("save_popularity", { items });
    console.log(JSON.stringify({ dus: due.length, lus: items.length }));
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ ok: false }, { status: 502 });
  }
});
