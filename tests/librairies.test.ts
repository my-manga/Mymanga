import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { ARCHAMBAULT, parseArchambault, parsePortage, parseWhen, PORTAGE, readShop } from "../scripts/shops-lib";
import { importVersions } from "../scripts/versions-lib";
import { ALICE, testDb } from "./helpers";

const [T1, T2, COLLECTOR, UNKNOWN] = ["9782344062814", "9782811693558", "9782344025390", "9782811668648"];
const archambault = (isbn: string, when: string) => `<table><tr>\n<td>Date de parution</td>\n      <td>${when}</td></tr><tr><td>ISBN</td>\n<td>${isbn}</td></tr></table>`;
const portage = (isbn: string, when: string) => `<div class="produit-resultat" data-id="1" data-prix="13.95"><div><div>Date de parution :</div> ${when}</div><div><div>ISBN :</div> ${isbn}</div>  </div>`;

describe("lecture des fiches", () => {
  it("distingue le mois du jour, et ne devine rien", () => {
    expect(parseWhen("Février 2027")).toEqual({ day: "2027-02-01", precision: "month" });
    expect(parseWhen("1er août 2026")).toEqual({ day: "2026-08-01", precision: "day" });
    for (const raw of ["31 février 2027", "Hiver 2027", "2027", ""]) expect(parseWhen(raw)).toEqual({ day: null, precision: null });
  });
  it("lit Archambault, seulement si l'ISBN est le bon", () => {
    expect(parseArchambault(archambault(T1, "Février 2027"), T1, "13.95")).toEqual({ isbn: T1, day: "2027-02-01", precision: "month", price: 1395 });
    expect(parseArchambault(archambault(T2, "Février 2027"), T1, "13.95")).toBeNull();
  });
  it("ne garde du Portage que les jours passés", () => {
    expect(parsePortage(portage(T1, "19 octobre 2026"), T1, "2026-12-29")).toEqual({ isbn: T1, day: "2026-10-19", precision: "day", price: 1395 });
    expect(parsePortage(portage(T1, "19 mars 2027"), T1, "2026-12-29")).toEqual({ isbn: T1, day: null, precision: null, price: 1395 });
  });
});

describe("arrêt", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (...replies: (() => Response)[]) => { const f = vi.fn(async () => replies.shift()!()); vi.stubGlobal("fetch", f); return f; };
  it("s'arrête au premier refus, sans essayer le livre suivant", async () => {
    const f = answer(() => new Response("", { status: 429 }));
    expect(await readShop(ARCHAMBAULT, [T1!, T2!])).toEqual({ items: [], blocked: "réponse 429", failed: 0 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("prend une page de vérification pour un refus", async () => {
    answer(() => new Response("<html>Es-tu un robot ?"));
    expect((await readShop(ARCHAMBAULT, [T1!])).blocked).toMatch(/ne répond plus/);
  });
  it("une panne du site n'est pas un refus, un livre absent non plus", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer(() => new Response("", { status: 503 }), () => new Response("<html>"));
    expect(await readShop(PORTAGE, [T1!, T2!])).toEqual({ items: [], blocked: null, failed: 1 });
  });
});

describe("en base", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
  const one = async (sql: string) => Object.values((await rows(sql))[0]!)[0];
  const save = async (shop: string, item: object) => (await t.db.query<{ r: object }>("select save_shop($1, 'https://exemple.ca', $2) r", [shop, JSON.stringify([item])])).rows[0]!.r;
  const qc = () => rows("select qc_date::text d, qc_date_status s from volume_qc join volume v on v.id = volume_id where v.number = 1");
  const claim = async () => (await one("select claim_shop_isbns()")) as { isbns: string[]; stopped: string[] };
  beforeAll(async () => {
    t = await testDb();
    const serie = { "Série": "Bleach", "Éditeur": "Glénat" };
    await importCatalogue(t.db, { series: [{ ...serie, "Tomes parus en français": "2" }], isbns: [{ ...serie, Tome: "1", ISBN: T1! }, { ...serie, Tome: "2", ISBN: T2! }] });
    await importVersions(t.db, [{ ...serie, Tome: "1", Version: "Édition limitée", Genre: "Limitée", ISBN: COLLECTOR! }]);
    await t.db.query("insert into follow (user_id, edition_id) select $1, id from edition", [ALICE]);
  }, 60_000);
  afterAll(() => t.db.close());

  it("le mois d'abord, puis le jour confirmé, que rien ne fait reculer", async () => {
    expect(await save("Archambault", { isbn: T1, day: "2026-02-01", precision: "month", price: 1395 })).toEqual({ dates: 1, prix: 1, versions: 0, inconnus: 0 });
    expect(await qc()).toEqual([{ d: "2026-02-01", s: "month" }]);
    expect(await rows("select price_cents, price_from from my_wants")).toEqual([{ price_cents: 1395, price_from: "Archambault" }]);
    await save("Librairie du Portage", { isbn: T1, day: "2026-02-12", precision: "day", price: 1295 });
    await save("Archambault", { isbn: T1, day: "2026-02-01", precision: "month", price: 1395 });
    expect(await qc()).toEqual([{ d: "2026-02-12", s: "confirmed" }]);
    expect(await rows("select price_cents, price_from from best_price")).toEqual([{ price_cents: 1395, price_from: "Archambault" }]);
  });
  it("un jour confirmé par une autre source reste en place", async () => {
    await save("Interforum Canada", { isbn: T2, day: "2026-05-15", precision: "day", price: null });
    expect(await save("Librairie du Portage", { isbn: T2, day: "2026-05-20", precision: "day", price: null })).toMatchObject({ dates: 0 });
  });
  it("une sortie reportée : le jour qui contredit le mois d'Archambault est écarté", async () => {
    await save("Archambault", { isbn: T1, day: "2026-03-01", precision: "month", price: 1395 });
    expect(await qc()).toEqual([{ d: "2026-03-01", s: "month" }]);
    expect(await save("Librairie du Portage", { isbn: T1, day: "2026-02-12", precision: "day", price: 1295 })).toMatchObject({ dates: 0, prix: 1 });
    await save("Archambault", { isbn: T1, day: "2026-02-01", precision: "month", price: 1395 });
    await save("Librairie du Portage", { isbn: T1, day: "2026-02-12", precision: "day", price: 1295 });
    expect(await qc()).toEqual([{ d: "2026-02-12", s: "confirmed" }]);
  });
  it("la sortie d'une version ne touche pas celle du tome", async () => {
    expect(await save("Archambault", { isbn: COLLECTOR, day: "2027-02-01", precision: "month", price: 1495 })).toEqual({ dates: 0, prix: 0, versions: 1, inconnus: 0 });
    expect(await rows("select qc_date::text d, qc_precision p, qc_price_cents c, qc_from f from variant")).toEqual([{ d: "2027-02-01", p: "month", c: 1495, f: "Archambault" }]);
    expect(await qc()).toEqual([{ d: "2026-02-12", s: "confirmed" }]);
    const version = async () => (await rows("select qc_date::text d, qc_precision p from variant"))[0];
    await save("Librairie du Portage", { isbn: COLLECTOR, day: "2026-11-27", precision: "day", price: null });
    expect(await version()).toEqual({ d: "2027-02-01", p: "month" });
    await save("Librairie du Portage", { isbn: COLLECTOR, day: "2027-02-12", precision: "day", price: null });
    await save("Archambault", { isbn: COLLECTOR, day: "2027-02-01", precision: "month", price: null });
    expect(await version()).toEqual({ d: "2027-02-12", p: "day" });
    await t.db.query("insert into variant_wish (user_id, variant_id) select $1, id from variant", [ALICE]);
    expect(await rows(`select price_cents, price_from from wish_list('${ALICE}')`)).toEqual([{ price_cents: 1495, price_from: "Archambault" }]);
  });
  it("compte un ISBN absent du catalogue, sans rien créer", async () =>
    expect(await save("Archambault", { isbn: UNKNOWN, day: "2027-02-01", precision: "month", price: 1395 })).toEqual({ dates: 0, prix: 0, versions: 0, inconnus: 1 }));
  it("chaque ISBN une fois par semaine, et un site qui refuse reste arrêté", async () => {
    await t.db.query("update release_date set released_on = date_trunc('month', now())::date where precision = 'month'");
    await t.db.query("update volume_isbn set listed_on = current_date - 10");
    await t.db.query("update variant set qc_date = current_date");
    await t.db.query("select stop_shop('Archambault', 'réponse 403')");
    const first = await claim();
    expect(first).toMatchObject({ stopped: ["Archambault"] });
    expect(first.isbns.toSorted()).toEqual([COLLECTOR, T1].toSorted()); // T2 a déjà son jour, donné par une autre source
    expect((await claim()).isbns).toEqual([]);
    await t.db.query("update shop_reading set checked_at = now() - interval '5 minutes'");
    expect((await claim()).isbns).toEqual([]);
    await t.db.query("update shop_reading set checked_at = now() - interval '6 days'");
    expect((await claim()).isbns).toHaveLength(2);
  });
  it("personne d'autre ne peut écrire ni avancer la lecture", async () => {
    await t.as("authenticated", ALICE);
    for (const sql of ["select claim_shop_isbns()", "select save_shop('X', 'x', '[]')", "select * from shop_stopped"]) await expect(rows(sql)).rejects.toThrow(/permission denied/);
    await t.as("postgres");
  });
});
