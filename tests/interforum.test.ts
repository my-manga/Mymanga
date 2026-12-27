import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { fetchListing, parseListing } from "../scripts/interforum-lib";
import { ALICE, testDb } from "./helpers";

const A = "9791032721216", B = "9791042021672";
const product = (sku: string, day: string, price: string) => `<li class="product type-product instock"><h2>Tome</h2><span><bdi><span class="s">&#36;</span>${price}</bdi></span>
  <div>Date de sortie : <span class="bold-date">${day}</span></div><a data-product_id="1" data-product_sku="${sku}">Lire</a></li>`;

describe("liste d'Interforum", () => {
  it("lit l'ISBN, la date et le prix", () =>
    expect(parseListing(`<ul>${product(A, "04 Décembre 2026", "14.95")}${product(`${B} `, "1er août 2025", "9.95")}</ul>`)).toEqual([
      { isbn: A, day: "2026-12-04", price: 1495 }, { isbn: B, day: "2025-08-01", price: 995 }]));
  it("laisse de côté ce qui ne se lit pas", () =>
    expect(parseListing(product("jeu-123", "04 Décembre 2026", "14.95") + product(A, "31 février 2026", "0.00") + product(B, "bientôt", "9.95"))).toEqual([{ isbn: B, day: null, price: 995 }]));
  it("reconnaît la fin de la liste, et signale une page devenue illisible", async () => {
    const answer = (status: number, body = "") => vi.stubGlobal("fetch", async () => new Response(body, { status }));
    answer(301); expect(await fetchListing(237)).toBeNull();
    answer(200, "<html>"); await expect(fetchListing(2)).rejects.toThrow(/illisible/);
    vi.unstubAllGlobals();
  });
});

describe("en base", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string) => (await t.db.query(sql)).rows;
  const claim = async () => ((await rows("select claim_listing() as p"))[0] as { p: number | null }).p;
  const save = (partner: string, price: number, links: boolean) =>
    t.db.query("select save_retail($1, 'https://exemple.ca', $2, $3)", [partner, JSON.stringify([{ isbn: A, day: "2026-01-09", price }]), links]);
  beforeAll(async () => {
    t = await testDb();
    const base = { "Série": "Frieren", "Éditeur": "Ki-oon" };
    await importCatalogue(t.db, { series: [{ ...base, "Tomes parus en français": "1" }], isbns: [{ ...base, Tome: "1", ISBN: A }] });
    await t.db.query("insert into follow (user_id, edition_id) select $1, id from edition", [ALICE]);
  }, 60_000);
  afterAll(() => t.db.close());

  it("le prix du distributeur sert faute de prix en librairie, avec sa provenance", async () => {
    await save("Interforum Canada", 1495, false);
    expect(await rows("select price_cents, price_from from my_wants")).toEqual([{ price_cents: 1495, price_from: "Interforum Canada" }]);
    expect(await rows("select url from offer")).toEqual([{ url: "https://exemple.ca" }]);
    expect(await rows("select qc_date::text as on, qc_date_status as s from volume_qc")).toEqual([{ on: "2026-01-09", s: "confirmed" }]);
    await save("leslibraires.ca", 1395, true);
    expect(await rows("select price_cents, price_from from my_wants")).toEqual([{ price_cents: 1395, price_from: "leslibraires.ca" }]);
  });
  it("la date de réimpression d'un vieux tome est ignorée, son prix reste", async () => {
    for (const sql of ["delete from release_date", "delete from offer", "update volume_isbn set published_year = 2012"]) await t.db.query(sql);
    await save("Interforum Canada", 1495, false);
    expect(await rows("select qc_date_status as s from volume_qc")).toEqual([{ s: "unknown" }]);
    expect(await rows("select price_cents from offer")).toEqual([{ price_cents: 1495 }]);
  });
  it("une page aux deux heures, nouveautés et suite en alternance", async () => {
    const pages: number[] = [];
    for (let i = 0; i < 6; i++) {
      pages.push(await claim() as number);
      expect(await claim()).toBeNull();
      await t.db.query("update listing_turn set ran_at = now() - interval '3 hours'");
    }
    expect(pages).toEqual([4, 2, 5, 3, 6, 1]);
  });
  it("personne d'autre ne peut avancer la lecture", async () => {
    await t.as("authenticated", ALICE);
    await expect(rows("select claim_listing()")).rejects.toThrow(/permission denied/);
    await t.as("postgres");
  });
});
