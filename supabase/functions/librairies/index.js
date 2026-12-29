// src/lib/isbn.ts
var checkDigit = (first12) => (10 - [...first12].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10) % 10;
function toIsbn13(raw) {
  const s = raw.replace(/[-\s]/g, "").toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) return checkDigit(s.slice(0, 12)) === Number(s[12]) ? s : null;
  if (!/^\d{9}[\dX]$/.test(s)) return null;
  const sum = [...s].reduce((n, c, i) => n + (c === "X" ? 10 : Number(c)) * (10 - i), 0);
  if (sum % 11) return null;
  const body = `978${s.slice(0, 9)}`;
  return body + checkDigit(body);
}

// src/lib/text.ts
var searchKey = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// scripts/shops-lib.ts
var Blocked = class extends Error {
};
var MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
function parseWhen(text) {
  const m = /^(?:(\d{1,2})(?:er)? )?(\p{L}+) (\d{4})$/u.exec(text.trim());
  const month = m ? MONTHS.indexOf(searchKey(m[2])) + 1 : 0;
  if (!m || !month) return { day: null, precision: null };
  const day = `${m[3]}-${String(month).padStart(2, "0")}-${(m[1] ?? "1").padStart(2, "0")}`;
  const date = /* @__PURE__ */ new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || !date.toISOString().startsWith(day)) return { day: null, precision: null };
  return { day, precision: m[1] ? "day" : "month" };
}
var cents = (raw) => {
  const n = Math.round(Number(raw?.replace(",", ".") ?? 0) * 100);
  return n >= 100 && n <= 5e4 ? n : null;
};
async function get(url, redirect = "follow") {
  const res = await fetch(url, { headers: { "user-agent": "catalogue-manga/1.0" }, signal: AbortSignal.timeout(2e4), redirect });
  if ([401, 403, 429].includes(res.status)) throw new Blocked(`réponse ${res.status}`);
  if (res.status >= 400) throw new Error(`${new URL(url).host} : ${res.status}`);
  return res;
}
var pause = () => new Promise((done) => setTimeout(done, 2e3));
function parseArchambault(html, isbn, price) {
  const cell = (name) => new RegExp(`<td>\\s*${name}\\s*</td>\\s*<td>\\s*([^<]*?)\\s*</td>`).exec(html)?.[1] ?? "";
  if (toIsbn13(cell("ISBN")) !== isbn) return null;
  return { isbn, ...parseWhen(cell("Date de parution")), price: cents(price) };
}
var ARCHAMBAULT = {
  name: "Archambault",
  site: "https://www.archambault.ca",
  async read(isbn) {
    const res = await get(`${this.site}/search/suggest.json?q=${isbn}&resources%5Btype%5D=product`);
    const found = await res.json().catch(() => {
      throw new Blocked("la recherche ne répond plus comme prévu");
    });
    const product = found.resources?.results?.products?.[0];
    if (!product) return null;
    await pause();
    return parseArchambault(await (await get(`${this.site}/products/${encodeURIComponent(product.handle)}`)).text(), isbn, product.price);
  }
};
function parsePortage(html, isbn, today) {
  const field = (name) => new RegExp(`<div>${name} :</div>\\s*([^<]*?)\\s*</div>`).exec(html)?.[1] ?? "";
  if (toIsbn13(field("ISBN")) !== isbn) return null;
  const when = parseWhen(field("Date de parution"));
  const out = when.precision === "day" && when.day <= today;
  return { isbn, day: out ? when.day : null, precision: out ? "day" : null, price: cents(/data-prix="([\d.,]+)"/.exec(html)?.[1]) };
}
var PORTAGE = {
  name: "Librairie du Portage",
  site: "https://www.librairieduportage.com",
  async read(isbn) {
    const res = await get(`${this.site}/produits/?filtre-isbn=${isbn}`, "manual");
    const to = res.headers.get("location");
    if (!to) return null;
    const url = new URL(to, this.site);
    if (url.origin !== this.site || !url.pathname.startsWith("/produits/fiche/")) throw new Blocked("la recherche mène ailleurs");
    await pause();
    const today = (/* @__PURE__ */ new Date()).toLocaleDateString("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" });
    return parsePortage(await (await get(url.href)).text(), isbn, today);
  }
};
var SHOPS = [ARCHAMBAULT, PORTAGE];
async function readShop(shop, isbns) {
  const items = [];
  let failed = 0;
  for (const [i, isbn] of isbns.entries()) {
    try {
      if (i > 0) await pause();
      const item = await shop.read(isbn);
      if (item && (item.day || item.price)) items.push(item);
    } catch (e) {
      if (e instanceof Blocked) return { items, blocked: e.message, failed };
      console.error(shop.name, isbn, e.message);
      failed++;
    }
  }
  return { items, blocked: null, failed };
}

// supabase/functions/librairies/source.ts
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
    const { isbns, stopped } = await rpc("claim_shop_isbns", {});
    const report = { lus: isbns.length };
    for (const shop of SHOPS.filter((s) => isbns.length && !stopped.includes(s.name))) {
      const { items, blocked, failed } = await readShop(shop, isbns);
      const saved = items.length ? await rpc("save_shop", { partner: shop.name, site: shop.site, items }) : {};
      if (blocked) {
        console.error("lecture arrêtée", shop.name, blocked);
        await rpc("stop_shop", { shop: shop.name, reason: blocked });
      }
      report[shop.name] = { ...saved, ...failed && { échecs: failed }, ...blocked && { arrêt: blocked } };
    }
    console.log(JSON.stringify(report));
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ ok: false }, { status: 502 });
  }
});
