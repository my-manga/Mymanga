// scripts/popularity-lib.ts
var API = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/fr.wikipedia/all-access/user";
function period(today) {
  const end = /* @__PURE__ */ new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  const start = new Date(end);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  end.setUTCDate(0);
  const text = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");
  return { from: text(start), to: text(end) };
}
var PAUSE = 8e3;
async function viewsOf(article, today) {
  const { from, to } = period(today);
  const res = await fetch(`${API}/${encodeURIComponent(article.replaceAll(" ", "_"))}/monthly/${from}/${to}`, { headers: { "User-Agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(2e4) });
  if (res.status === 404) return { views: 0 };
  if (res.status === 429 || res.status === 503) return { wait: Number(res.headers.get("retry-after")) || 60 };
  if (!res.ok) throw new Error(`Wikimedia : ${res.status}`);
  return { views: (await res.json()).items.reduce((n, m) => n + m.views, 0) };
}

// supabase/functions/popularite/source.ts
async function rpc(name, body) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`${name} : ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : await res.json();
}
Deno.serve(async () => {
  try {
    const due = await rpc("due_popularity", { most: 5 });
    const items = [];
    for (const [i, { series_id, article }] of due.entries()) {
      if (i) await new Promise((next) => setTimeout(next, PAUSE));
      const answer = await viewsOf(article, (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
      if ("wait" in answer) break;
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
