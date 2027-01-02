// Garde une copie de la collection pour le magasin sans réseau. Le réseau passe toujours en premier.
const PAGES = "mymanga-pages-1";
const FILES = "mymanga-fichiers-1";
const COVERS = "mymanga-couvertures-1";
const KEEP = /^\/(collection|achats|commandes|lecture|prets|nouveautes|a-venir|edition\/\d+|tome\/\d+)$/;
const OFFLINE = "/hors-ligne";
const BRAND = ["/marque/logo.svg", "/marque/tomo.webp?v=1"]; // pour la page sans réseau

self.addEventListener("install", (e) => e.waitUntil(caches.open(FILES).then((c) => c.addAll([OFFLINE, ...BRAND])).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("mymanga-") && name !== PAGES && name !== FILES && name !== COVERS) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener("message", (e) => {
  if (e.data === "garder") e.waitUntil(Promise.allSettled(["/collection", "/achats", "/commandes"].map(async (path) => keep(path, await fetch(path, { headers: { Accept: "text/html" } })))));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/marque/")) e.respondWith(file(e.request, FILES, 150));
  else if (url.pathname.startsWith("/couverture/petite/")) e.respondWith(file(e.request, COVERS, 600));
  else if (e.request.mode === "navigate") e.respondWith(page(e, url));
});

async function file(request, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  // Une image vide (.svg) veut dire « pas encore de couverture » : on la redemandera.
  if (res.ok && !(name === COVERS && res.headers.get("content-type")?.includes("svg"))) {
    await cache.put(request, res.clone());
    // Les vieux fichiers s'accumulent : on garde les plus récents.
    const old = (await cache.keys()).filter((r) => new URL(r.url).pathname !== OFFLINE && !new URL(r.url).pathname.startsWith("/marque/"));
    await Promise.all(old.slice(0, Math.max(0, old.length - max)).map((r) => cache.delete(r)));
  }
  return res;
}

async function page(e, url) {
  try {
    const res = await fetch(e.request);
    if (KEEP.test(url.pathname)) e.waitUntil(keep(url.pathname + url.search, res.clone()));
    return res;
  } catch {
    const hit = await caches.open(PAGES).then((c) => c.match(url.pathname + url.search));
    return hit ?? (await caches.match(OFFLINE)) ?? Response.error();
  }
}

async function keep(key, res) {
  if (!res.ok || res.redirected || !res.headers.get("content-type")?.includes("text/html")) return;
  const headers = new Headers(res.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  // La copie se signale elle-même : un avis s'affiche (globals.css).
  const html = (await res.text()).replace("<html ", '<html data-copie="" ');
  await (await caches.open(PAGES)).put(key, new Response(html, { headers }));
}

// ---------- Notifications ----------
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data?.json() ?? {}; } catch { /* message illisible : on affiche quand même quelque chose, l'iPhone l'exige */ }
  e.waitUntil(Promise.allSettled([
    self.registration.showNotification(m.title ?? "Du nouveau dans tes séries", { body: m.body, tag: m.tag, lang: "fr-CA", icon: "/icones/192.png", badge: "/icones/pastille.png", data: { url: m.url ?? "/alertes" } }),
    m.count ? self.navigator.setAppBadge?.(m.count) : undefined,
  ]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url ?? "/alertes", location.origin);
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))[0];
    // Une fenêtre pas encore contrôlée par ce fichier refuse de naviguer : on en ouvre une autre.
    if (open) try { return await (await open.navigate(url.href))?.focus(); } catch { /* suite */ }
    return self.clients.openWindow(url.href);
  })());
});
