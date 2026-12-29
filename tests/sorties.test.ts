import { afterAll, beforeAll, expect, it } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { importVersions } from "../scripts/versions-lib";
import { ALICE, testDb } from "./helpers";

const [T1, T2, T3, COLLECTOR] = ["9782344062814", "9782811693558", "9782811668648", "9782344025390"];
let t: Awaited<ReturnType<typeof testDb>>;
const list = async () => (await t.db.query<{ n: string; x: string | null }>("select number::int n, variant_name x from qc_releases order by released_on, number, variant_id nulls first")).rows;

beforeAll(async () => {
  t = await testDb();
  const serie = { "Série": "Bleach", "Éditeur": "Glénat" };
  await importCatalogue(t.db, { series: [{ ...serie, "Tomes parus en français": "4" }], isbns: [T1, T2, T3].map((isbn, i) => ({ ...serie, Tome: `${i + 1}`, ISBN: isbn! })) });
  await importVersions(t.db, [{ ...serie, Tome: "1", Version: "Édition limitée", Genre: "Limitée", ISBN: COLLECTOR! }]);
}, 60_000);
afterAll(() => t.db.close());

it("un visiteur voit les dates relevées du mois en cours et après, avec la source, sans les estimations ni les dates d'une seule personne", async () => {
  const month = async (n: number) => (await t.db.query<{ d: string }>("select (date_trunc('month', now() at time zone 'America/Toronto') + make_interval(months => $1))::date::text d", [n])).rows[0]!.d;
  const [before, now, after] = [await month(-1), await month(0), await month(1)];
  await t.db.query("select save_shop('Archambault', 'https://exemple.ca', $1)", [JSON.stringify([
    { isbn: T1, day: now, precision: "month", price: 1395 }, { isbn: T2, day: before, precision: "month", price: 1395 }, { isbn: COLLECTOR, day: after, precision: "month", price: 3795 }])]);
  await t.db.query("insert into source (name, kind) values ('Essai', 'web')");
  await t.db.query("insert into release_date (volume_id, territory, source_id, released_on) select v.id, 'FR', s.id, $1::date from volume v, source s where v.number = 3 and s.name = 'Essai'", [after]);
  await t.db.query("insert into release_note (user_id, volume_id, released_on) select $1, id, $2::date from volume where number = 4", [ALICE, after]);
  for (const role of ["anon", "authenticated"] as const) {
    await t.as(role, role === "anon" ? "" : ALICE);
    expect(await list()).toEqual([{ n: 1, x: null }, { n: 1, x: "Édition limitée" }]);
  }
  expect((await t.db.query("select date_from, price_cents, price_from from qc_releases where variant_id is not null")).rows).toEqual([{ date_from: "Archambault", price_cents: 3795, price_from: "Archambault" }]);
  await t.as("postgres");
});
