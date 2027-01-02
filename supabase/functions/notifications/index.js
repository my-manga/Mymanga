// src/lib/dates.ts
function describeQcDate(date, status) {
  if (!date || status === "unknown") return "Date au Québec inconnue";
  const d = /* @__PURE__ */ new Date(`${date}T12:00:00Z`);
  const month = d.toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  const day = d.toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/^1 /, "1er ");
  if (status === "month") return month;
  if (status === "estimated") return `vers ${month}, estimation`;
  if (status === "mine") return `${day}, ta date`;
  return status === "announced" ? `${day}, à confirmer` : day;
}
var formatDay = (day) => describeQcDate(day, "confirmed");

// src/lib/news.ts
function newsOf({ kind, qc_date, qc_date_status }) {
  if (kind === "paru") return "Paru en français, date au Québec inconnue";
  if (kind === "date") return `Arrive au Québec : ${describeQcDate(qc_date, qc_date_status)}`;
  if (qc_date_status === "month") return `Prévu au Québec en ${describeQcDate(qc_date, "month")}, jour exact inconnu`;
  return qc_date_status === "announced" ? `Annoncé au Québec pour le ${formatDay(qc_date)}` : `Sorti au Québec le ${formatDay(qc_date)}`;
}

// src/lib/push.ts
var utf8 = (s) => new TextEncoder().encode(s);
var b64 = (b) => btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
var unb64 = (s) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
var join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};
var EC = { name: "ECDH", namedCurve: "P-256" };
var SIGN = { name: "ECDSA", namedCurve: "P-256" };
async function newKeys() {
  const pair = await crypto.subtle.generateKey(SIGN, true, ["sign", "verify"]);
  return { public: b64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), private: await crypto.subtle.exportKey("jwk", pair.privateKey) };
}
async function hkdf(salt, secret, info, bytes) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}
async function encrypt(device, text, pair, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const { publicKey, privateKey } = pair ?? await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const theirs = unb64(device.p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, EC, false, []) }, privateKey, 256));
  const secret = await hkdf(unb64(device.auth), shared, join(utf8("WebPush: info\0"), theirs, ours), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, secret, utf8("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const nonce = await hkdf(salt, secret, utf8("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, join(utf8(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, body);
}
async function vapid(endpoint, keys, site, now = Date.now()) {
  const part = (o) => b64(utf8(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1e3) + 12 * 3600, sub: site })}`;
  const key = await crypto.subtle.importKey("jwk", keys.private, SIGN, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(unsigned)));
  return `vapid t=${unsigned}.${b64(signature)}, k=${keys.public}`;
}
var nameOf = (n) => `${n.title}${n.edition_name === "Simple" ? "" : `, édition ${n.edition_name}`}, ${n.label ?? `tome ${n.number}`}`;
function messageOf(items) {
  if (!items.length) return { title: "C'est en marche", body: "Tu recevras ici les nouveautés de tes séries.", url: "/alertes", tag: "bienvenue", count: 0 };
  if (items.length === 1) return { title: nameOf(items[0]), body: newsOf(items[0]), url: `/tome/${items[0].volume_id}`, tag: `tome-${items[0].volume_id}`, count: 1 };
  const shown = items.slice(0, 3).map(nameOf).join("\n");
  return { title: `${items.length} nouveautés dans tes séries`, body: items.length > 3 ? `${shown}
et ${items.length - 3} de plus` : shown, url: "/alertes", tag: "nouveautes", count: items.length };
}
async function send(device, message, keys, site) {
  try {
    const res = await fetch(device.endpoint, {
      method: "POST",
      signal: AbortSignal.timeout(1e4),
      redirect: "error",
      headers: { Authorization: await vapid(device.endpoint, keys, site), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal" },
      body: await encrypt(device, JSON.stringify(message))
    });
    if (res.ok) return "reçu";
    if (res.status === 404 || res.status === 410) return "parti";
    console.error("notification refusée", new URL(device.endpoint).host, res.status, (await res.text()).slice(0, 200));
  } catch (e) {
    console.error("notification", e.message);
  }
  return "échec";
}

// supabase/functions/notifications/source.ts
var SITE = Deno.env.get("SITE_URL") ?? "https://mymanga.myrion.ca";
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
async function keysOf() {
  const kept = await rpc("push_keys", {});
  if (kept) return kept;
  const fresh = await newKeys();
  return rpc("push_keys", { new_public: fresh.public, new_private: fresh.private });
}
Deno.serve(async () => {
  try {
    const keys = await keysOf();
    const total = { reçu: 0, parti: 0, échec: 0 };
    await Promise.all((await rpc("claim_pushes", {})).map(async ({ user_id, devices, items }) => {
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
