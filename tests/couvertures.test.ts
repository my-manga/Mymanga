import { readdirSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../src/app/couverture/[taille]/[tome]/route";
import { coverOrigin, coverPath, hostedCover } from "../src/lib/covers";
import data from "../src/lib/covers.json";
import { pickBooks } from "../src/lib/pick-cover";

const batches = data as unknown as { source: string; date: string; files: Record<string, string> }[];
const all = batches.flatMap((b) => Object.entries(b.files).map(([key, name]) => ({ key, name, source: b.source })));
const ask = (tome: string, taille = "petite") => GET(new Request("http://site.test/"), { params: Promise.resolve({ taille, tome }) });
function base(answer: (table: string, url: URL) => unknown) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://base.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "cle");
  const calls: { url: string; cache?: RequestCache; revalidate?: unknown }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit & { next?: unknown }) => {
    const url = new URL(String(input));
    calls.push({ url: String(input), cache: init?.cache, revalidate: init?.next });
    const res = answer(url.pathname.split("/").pop()!, url);
    return res instanceof Response ? res : Response.json(res);
  });
  return calls;
}
const image = () => new Response("image", { headers: { "Content-Type": "image/jpeg" } });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("a les deux fichiers de chaque couverture, et aucun de trop", () => {
  const files = all.filter((f) => f.name);
  expect(readdirSync("public/couvertures").sort()).toEqual(["g", "p"]);
  expect(readdirSync("public/couvertures/p").sort()).toEqual([...new Set(files.map((f) => `${f.name}.avif`))].sort());
  expect(readdirSync("public/couvertures/g").sort()).toEqual([...new Set(files.map((f) => `${f.name}.${f.source === "editeur" ? "webp" : "avif"}`))].sort());
  expect(new Set(all.map((f) => f.key)).size).toBe(all.length);
});

it("donne l'adresse directe du fichier, sans passer par une fonction", () => {
  expect(coverPath(2941, null, false)).toMatch(/^\/couvertures\/p\/tome-2941-[0-9a-f]{6}\.avif$/);
  expect(coverPath(2941, null, true)).toMatch(/^\/couvertures\/g\/tome-2941-[0-9a-f]{6}\.webp$/);
  expect(coverOrigin(2941)?.source).toBe("editeur");
  expect(coverPath(null, null, false)).toBeNull();
});

it("cherche sur demande l'image d'un tome nouveau", () => {
  expect(coverPath([99999999, 2941], null, false)).toBe("/couverture/petite/99999999-2941?v=16");
});

it("montre la version avant le tome, et le tome si la version est nouvelle et sans image", async () => {
  expect(coverPath(2941, 99999999, false)).toBe("/couverture/petite/v99999999-2941?v=16");
  base(() => []);
  expect((await ask("v99999999-2941")).headers.get("location")).toBe(hostedCover("2941", false));
});

it("ne retient un tirage promotionnel que s'il est seul, et un collector en dernier", () => {
  const book = (isbn13: string, published_year: number) => ({ isbn13, published_year });
  const promo = book("9782344041420", 2020), normal = book("9782723400000", 1990), collector = book("9782811666408", 2024);
  expect(pickBooks([promo, collector, normal], new Set([collector.isbn13]))).toEqual([normal, collector]);
  expect(pickBooks([promo], new Set())).toEqual([promo]);
});

it("redirige une ancienne adresse vers le fichier, sans interroger la base", async () => {
  const calls = base(() => []);
  const res = await ask("2941-2942");
  expect([res.status, res.headers.get("location"), calls.length]).toEqual([307, hostedCover("2941", false), 0]);
});

it("ne garde rien dans le cache de Vercel qui compte les écritures", async () => {
  const calls = base((table) => (table === "volume_isbn" ? [{ isbn13: "9782000000006", volume_id: 99999999, published_year: 2027, cover_hash: null, cover_id: null }] : table === "variant" ? [] : image()));
  const res = await ask("99999999");
  expect([res.status, res.headers.get("content-type")]).toEqual([200, "image/jpeg"]);
  expect(res.headers.get("cache-control")).toContain("s-maxage=");
  expect(calls.length).toBe(3);
  for (const call of calls) expect([call.cache, call.revalidate]).toEqual(["no-store", undefined]);
});
