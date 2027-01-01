import { afterAll, beforeAll, expect, it } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { importVersions } from "../scripts/versions-lib";
import { collectionToCsv } from "../src/lib/collection-csv";
import { ALICE, BOB, testDb } from "./helpers";

let t: Awaited<ReturnType<typeof testDb>>;
let v1: number, v2: number, collector: number, jacket: number;
const [ISBN1, ISBN2, COLLECTOR, MINE, OTHER] = ["9782344062814", "9782811693558", "9782344025390", "9782344027530", "9782811668648"];
const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
const one = async (sql: string) => Object.values((await rows(sql))[0]!)[0];
const own = (who: string, vol: number, variant: number | null = null) => rows(`insert into copy (user_id, volume_id, variant_id) values ('${who}', ${vol}, ${variant}) returning id`);
const find = async (isbn: string) => (await rows(`select volume_id::int v, owned, variant_id::int x, variant_name n, mine, jackets from find_isbn('${isbn}')`))[0];
const propose = (vol: number, name: string, isbn: string | null = null, both = false) => one(`select propose_variant(${vol}, '${name}', 'jaquette', ${isbn ? `'${isbn}'` : "null"}, null, ${both})::int`) as Promise<number>;

beforeAll(async () => {
  t = await testDb();
  const serie = { "Série": "Bleach", "Éditeur": "Glénat" };
  await importCatalogue(t.db, { series: [{ ...serie, "Tomes parus en français": "3" }], isbns: [{ ...serie, "Tome": "1", "ISBN": ISBN1 }, { ...serie, "Tome": "2", "ISBN": ISBN2 }, { ...serie, "Tome": "2", "ISBN": OTHER, "Année": "2024" }] });
  [v1, v2] = (await rows("select id::int from volume order by number")).map((r) => r.id as number) as [number, number];
  const version = { ...serie, "Tome": "1", "Version": "Édition collector", "Genre": "Collector", "ISBN": COLLECTOR };
  expect(await importVersions(t.db, [version, { ...serie, "Tome": "1", "Version": "Jaquette alternative", "Genre": "Jaquette" }, { ...version, "Tome": "2", "ISBN": OTHER }])).toBe(3);
  await expect(importVersions(t.db, [{ ...version, "Genre": "Inconnu" }])).rejects.toThrow(/illisible/);
  collector = Number(await one(`select id from variant where isbn13 = '${COLLECTOR}'`));
  jacket = Number(await one("select id from variant where isbn13 is null"));
});
afterAll(() => t.db.close());

it("n'envoie pas acheter le collector à la place du tome", async () => {
  expect(await one(`select isbn13 from best_isbn where volume_id = ${v2}`)).toBe(ISBN2);
});

it("compte un collector comme le tome, et deux versions comme un seul", async () => {
  await t.as("authenticated", ALICE);
  await own(ALICE, v1, collector);
  const shelf = async () => (await rows("select owned::float[] owned, numbers::float[] numbers from my_shelf"))[0];
  expect(await shelf()).toEqual({ owned: [1], numbers: [1, 2, 3] });
  await own(ALICE, v1);
  expect(await shelf()).toEqual({ owned: [1], numbers: [1, 2, 3] });
  expect(await one("select count(*)::int from my_missing")).toBe(2);
});

it("refuse la version d'un autre tome", async () => {
  await expect(own(ALICE, v2, collector)).rejects.toThrow(/foreign key/);
});

it("reconnaît la bonne version au scan, et fait choisir si le code-barres est partagé", async () => {
  await t.as("authenticated", ALICE);
  expect(await find(COLLECTOR)).toEqual({ v: v1, owned: true, x: collector, n: "Édition collector", mine: ["Édition collector", "Édition standard"], jackets: null });
  await t.as("authenticated", BOB);
  await own(BOB, v1);
  expect(await find(COLLECTOR)).toMatchObject({ owned: false, mine: ["Édition standard"] });
  expect(await find(ISBN1)).toMatchObject({ v: v1, owned: true, x: null, jackets: [{ id: jacket, name: "Jaquette alternative", owned: false }] });
  expect(await find(ISBN2)).toMatchObject({ v: v2, jackets: null, mine: [] });
});

it("garde une proposition privée, l'ajoute à la collection, puis la publie", async () => {
  await t.as("authenticated", BOB);
  await expect(rows(`insert into variant (volume_id, name, kind) values (${v1}, 'Pub', 'autre')`)).rejects.toThrow(/permission denied/);
  await expect(propose(v1, "Volée", ISBN2)).rejects.toThrow(/déjà pris/);
  await expect(propose(v1, "Copie", COLLECTOR)).rejects.toThrow(/déjà pris/);
  const mine = await propose(v1, "Salon de Montréal", MINE);
  expect(await rows(`select variant_id::int x from copy where volume_id = ${v1}`)).toEqual([{ x: mine }]); // à la place de la standard
  await expect(propose(v1, "Salon de Montréal")).rejects.toThrow(/unique/);
  // Le code-barres de l'édition standard ne doit pas la désigner.
  const shared = await propose(v1, "Exclusivité", ISBN1);
  expect(await one(`select isbn13 from variant where id = ${shared}`)).toBeNull();
  expect(await one(`select count(*)::int from copy where volume_id = ${v1}`)).toBe(2);
  expect(await find(MINE)).toMatchObject({ owned: true, x: mine });

  await t.as("authenticated", ALICE);
  expect(await find(MINE)).toBeUndefined();
  expect(await rows(`select 1 from variant where proposed_by is not null`)).toEqual([]);
  await rows(`delete from variant where id in (${mine}, ${collector})`); // ni celle d'un autre, ni celle du catalogue
  await t.as("postgres");
  expect(await one("select count(*)::int from variant")).toBe(5);
  await rows(`update variant set proposed_by = null where id = ${mine}`);
  await t.as("anon");
  expect(await one(`select name from variant where id = ${mine}`)).toBe("Salon de Montréal");

  await t.as("authenticated", BOB);
  await rows(`delete from variant where id = ${shared}`); // son exemplaire reste, en standard
  expect(await rows(`select variant_id::int x from copy where volume_id = ${v1} order by id`)).toEqual([{ x: mine }, { x: null }]);
  await expect(propose(v1, "a")).rejects.toThrow(/check/);
});

it("permet de vouloir le collector d'un tome possédé, et le montre aux proches", async () => {
  await t.as("authenticated", BOB);
  await rows(`insert into variant_wish values ('${BOB}', ${collector}); insert into wish values ('${BOB}', ${v2}), ('${BOB}', ${v1})`.split(";")[0]!);
  await rows(`insert into wish values ('${BOB}', ${v2}), ('${BOB}', ${v1})`);
  const list = [{ volume_id: v1, variant_name: "Édition collector", isbn13: COLLECTOR }, { volume_id: v2, variant_name: null, isbn13: ISBN2 }];
  expect(await rows("select volume_id::int, variant_name, isbn13 from my_wishes order by number")).toEqual(list);
  await expect(rows(`insert into variant_wish values ('${ALICE}', ${jacket})`)).rejects.toThrow(/row-level security/);
  const token = await one(`insert into wish_share (user_id) values ('${BOB}') returning token`);
  await t.as("authenticated", ALICE);
  expect(await rows(`select * from wish_list('${BOB}')`)).toEqual([]);
  await t.as("anon");
  expect(((await one(`select shared_wishes('${token}')`)) as { wishes: unknown[] }).wishes).toMatchObject(list);
  await expect(rows(`select * from wish_list('${BOB}')`)).rejects.toThrow(/permission denied/);
  await t.as("authenticated", BOB);
  await own(BOB, v1, collector);
  expect(await rows("select volume_id::int from my_wishes")).toEqual([{ volume_id: v2 }]);
});

it("efface les propositions privées avec le compte, mais pas les versions publiées", async () => {
  await t.as("authenticated", BOB);
  await propose(v2, "Brouillon");
  await rows("select delete_my_account()");
  await t.as("postgres");
  expect((await rows("select name from variant order by name")).map((r) => r.name)).toEqual(["Édition collector", "Édition collector", "Jaquette alternative", "Salon de Montréal"].sort((a, b) => a.localeCompare(b, "en")).sort());
  expect(await one("select count(*)::int from variant_wish")).toBe(0);
});

it("nomme les versions dans l'export", () => {
  const shelf = { edition_id: 1, title: "Bleach", edition_name: "Simple", publisher: "Glénat", status: "finished", numbers: [1, 2], owned: [1], upcoming: [], read: [], ordered: [] };
  expect(collectionToCsv([shelf], [{ edition_id: 1, number: 1, name: "Édition collector" }, { edition_id: 2, number: 9, name: "Autre" }])).toContain("1 (Édition collector)");
});
