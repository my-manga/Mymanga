import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { parseRetail, saveRetail } from "../scripts/retail-lib";
import { ALICE, testDb } from "./helpers";

const A = "9782344071137", B = "9782505142034", C = "9782820351722";

describe("fichier d'une librairie", () => {
  it("lit les colonnes et les formats courants", () => {
    const want = [{ isbn: A, day: "2027-03-15", price: 1295 }];
    expect(parseRetail(`EAN;Titre;Date de parution;Prix\n${A};Bleach;15/03/2027;12,95 $`).items).toEqual(want);
    expect(parseRetail(`isbn,date,prix\n${A},20270315,12.95`).items).toEqual(want);
  });
  it("compte les lignes illisibles sans rien deviner", () =>
    expect(parseRetail(`isbn,date,prix\n123,2027-03-15,12.95\n${A},bientôt,\n${B},2027-03,9.95`)).toEqual({ items: [{ isbn: B, day: null, price: 995 }], skipped: 2 }));
  it("refuse un fichier sans les bonnes colonnes", () => expect(() => parseRetail("titre,prix\nBleach,12")).toThrow(/ISBN/));
});

describe("en base", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string) => (await t.db.query(sql)).rows;
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  beforeAll(async () => {
    t = await testDb();
    const base = { "Série": "Bleach", "Éditeur": "Glénat" };
    await importCatalogue(t.db, { series: [{ ...base, "Tomes parus en français": "2" }], isbns: [{ ...base, Tome: "1", ISBN: A }, { ...base, Tome: "2", ISBN: B }] });
    await t.db.query("insert into follow (user_id, edition_id) select $1, id from edition", [ALICE]);
  }, 60_000);
  afterAll(() => t.db.close());

  it("date et prix arrivent dans les listes; un ISBN inconnu est compté", async () => {
    const items = [{ isbn: A, day: ago(30), price: 1295 }, { isbn: B, day: ago(-60), price: 1395 }, { isbn: C, day: ago(1), price: 1000 }];
    expect(await saveRetail(t.db, items)).toEqual({ dates: 2, prix: 2, inconnus: 1 });
    await t.as("authenticated", ALICE);
    expect(await rows("select number::int, price_cents, missing from my_wants")).toEqual([{ number: 1, price_cents: 1295, missing: 1 }]);
    expect(await rows("select number::int, qc_date::text as on, qc_date_status as s from coming_volumes")).toEqual([{ number: 2, on: ago(-60), s: "announced" }]);
  });
  it("le nouveau fichier remplace l'ancien, et personne d'autre ne peut écrire", async () => {
    await expect(rows("select save_retail('x', 'https://x', '[]')")).rejects.toThrow(/permission denied/);
    await t.as("postgres");
    await saveRetail(t.db, [{ isbn: A, day: null, price: 1350 }]);
    expect(await rows("select price_cents from offer order by 1")).toEqual([{ price_cents: 1350 }, { price_cents: 1395 }]);
  });
});
