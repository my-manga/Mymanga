import { afterAll, beforeAll, expect, it } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { formatDay } from "@/lib/dates";
import { ALICE, BOB, testDb } from "./helpers";

let t: Awaited<ReturnType<typeof testDb>>;
const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
const vol = (n: number) => `(select id from volume where number = ${n})`;
const order = (n: number, variant = "null") => rows(`insert into book_order (volume_id, variant_id) select ${vol(n)}, ${variant}`);
const orders = async () => (await rows("select number::int n, variant_name v from my_orders order by 1, 2")).map((r) => [r.n, r.v]);

beforeAll(async () => {
  t = await testDb();
  await importCatalogue(t.db, { series: [{ "Série": "Bleach", "Éditeur": "Glénat", "Tomes parus en français": "6" }],
    isbns: [{ "Série": "Bleach", "Éditeur": "Glénat", "Tome": "3", "ISBN": "9782344065662" }] });
  await rows("insert into source (name, kind) values ('Test', 'partner')");
  await rows(`insert into release_date (volume_id, territory, source_id, released_on, confirmed, dated_at) select ${vol(4)}, 'QC', id, (now() at time zone 'America/Toronto')::date - 2, true, now() from source where name = 'Test'`);
  await rows(`insert into variant (volume_id, name, kind) select ${vol(5)}, 'Collector', 'collector'`);
  await t.as("authenticated", ALICE);
});
afterAll(() => t.db.close());

it("suit la série et sort le tome des manquants, des achats, des alertes et des envies", async () => {
  await rows(`insert into copy (user_id, volume_id) select '${ALICE}', ${vol(1)}`);
  await rows(`insert into wish (user_id, volume_id) select '${ALICE}', id from volume where number in (3, 4)`);
  expect(await rows("select number::int n from my_alerts")).toEqual([{ n: 4 }]);
  await order(2); await order(3); await order(4);
  expect(await rows("select number::int n, missing from my_wants")).toEqual([{ n: 5, missing: 2 }]);
  expect(await rows("select * from my_alerts")).toEqual([]);
  expect(await rows("select * from my_wishes")).toEqual([]);
  expect(await rows("select owned::int[], ordered::int[] from my_shelf")).toEqual([{ owned: [1], ordered: [2, 3, 4] }]);
  await expect(order(2)).rejects.toThrow(/book_order_once/);
});

it("prévient au scan, puis s'efface à la réception", async () => {
  const noted = async (note: string) => (await rows(`update book_order set note = ${note} where volume_id = ${vol(3)} returning noted_on::text d`))[0]!.d;
  await t.as("postgres");
  const today = await noted("'Ma librairie'");
  expect(today).toMatch(/^20\d\d-/);
  await rows("alter table book_order disable trigger date_order_note"); await rows("update book_order set noted_on = '2026-12-01' where note is not null"); await rows("alter table book_order enable trigger date_order_note");
  await t.as("authenticated", ALICE);
  expect(await noted("'Ma librairie'")).toBe("2026-12-01"); // même texte, même date
  expect(await noted("'Ma librairie, 2 semaines'")).toBe(today);
  expect((await rows("select owned, orders->0->>'note' note, jsonb_array_length(orders) n from find_isbn('9782344065662')"))[0]).toEqual({ owned: false, note: "Ma librairie, 2 semaines", n: 1 });
  await rows(`insert into copy (user_id, volume_id) select '${ALICE}', ${vol(3)}`);
  expect((await rows("select owned, orders from find_isbn('9782344065662')"))[0]).toEqual({ owned: true, orders: null });
  expect(await orders()).toEqual([[2, null], [4, null]]);
});

it("distingue le collector commandé de l'édition standard", async () => {
  const collector = "(select id from variant)";
  await order(5, collector);
  await rows(`insert into copy (user_id, volume_id) select '${ALICE}', ${vol(5)}`); // la standard arrive : le collector est encore attendu
  expect(await orders()).toContainEqual([5, "Collector"]);
  await rows(`insert into copy (user_id, volume_id, variant_id) select '${ALICE}', ${vol(5)}, ${collector}`);
  expect((await orders()).map((o) => o[0])).toEqual([2, 4]);
  await rows(`delete from copy where volume_id = ${vol(5)} and variant_id is not null`);
  await order(5, collector);
  await rows(`update copy set variant_id = ${collector} where volume_id = ${vol(5)}`); // « C'est la mienne » : la standard devient le collector
  expect((await orders()).map((o) => o[0])).toEqual([2, 4]);
  await order(6);
  await expect(order(6, collector)).rejects.toThrow(/foreign key/); // version d'un autre tome
});

it("remet le tome dans les manquants si la commande est annulée, et reste privée", async () => {
  await rows(`delete from book_order where volume_id = ${vol(2)}`);
  expect(await rows("select number::int n from my_wants")).toEqual([{ n: 2 }]);
  await t.as("authenticated", BOB);
  expect(await rows("select * from book_order")).toEqual([]);
  expect(await rows("select * from my_orders")).toEqual([]);
  await expect(rows(`insert into book_order (user_id, volume_id) select '${ALICE}', ${vol(1)}`)).rejects.toThrow(/row-level security/);
  await t.as("anon");
  for (const v of ["book_order", "my_orders"]) await expect(rows(`select * from ${v}`)).rejects.toThrow(/permission denied/);
  await expect(rows("select * from find_isbn('9782344065662')")).rejects.toThrow(/permission denied/);
});

it("part avec le compte", async () => {
  await t.as("postgres");
  await rows(`delete from auth.users where id = '${ALICE}'`);
  expect(await rows("select count(*)::int n from book_order")).toEqual([{ n: 0 }]);
});

it("écrit la date d'une note comme on la dit", () => {
  expect([formatDay("2027-01-01"), formatDay("2027-01-11")]).toEqual(["1er janvier 2027", "11 janvier 2027"]);
});
