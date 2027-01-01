import { readdirSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../src/app/couverture/[taille]/[tome]/route";
import { HOSTED_COVERS, HOSTED_VOLUMES } from "../src/lib/hosted-covers";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("a un fichier pour chaque couverture hébergée, et l'inverse", () => {
  expect(readdirSync("public/couvertures").sort()).toEqual([...[...HOSTED_COVERS].map((isbn) => `${isbn}.webp`), ...[...HOSTED_VOLUMES].map((id) => `tome-${id}.webp`)].sort());
});

it("montre l'image d'un tome sans ISBN, sans interroger la base", async () => {
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ taille: "petite", tome: "2941-2942" }) });
  expect([res.status, res.headers.get("location")]).toEqual([307, "/couvertures/tome-2941.webp"]);
});

it("trouve la couverture d'un tome qui vient de recevoir son ISBN, malgré la copie gardée", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://base.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "cle");
  const fresh: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const table = new URL(String(input)).pathname.split("/").pop();
    if (init?.cache === "no-store") fresh.push(table!);
    const known = table === "volume_isbn" && init?.cache === "no-store";
    return Response.json(known ? [{ isbn13: "9782377175314", volume_id: 9161, cover_hash: null, cover_id: null }] : []);
  });
  const res = await GET(new Request("http://site.test/"), { params: Promise.resolve({ taille: "petite", tome: "9161" }) });
  expect(res.headers.get("Location")).toBe("/couvertures/9782377175314.webp");
  expect(fresh).toEqual(["volume_isbn"]);
});
