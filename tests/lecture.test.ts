import { afterAll, beforeAll, expect, it } from "vitest";
import { todayInQuebec } from "@/lib/dates";
import { importCatalogue } from "../scripts/import-lib";
import { ALICE, BOB, testDb } from "./helpers";

let t: Awaited<ReturnType<typeof testDb>>;
const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
const vol = (title: string, n: string) => `(select v.id from volume v join edition e on e.id = v.edition_id join series s on s.id = e.series_id where s.title = '${title}' and v.number in (${n}))`;

beforeAll(async () => {
  t = await testDb();
  await importCatalogue(t.db, { series: [
    { "Série": "Bleach", "Éditeur": "Glénat", "Tomes parus en français": "10" },
    { "Série": "GTO", "Éditeur": "Pika", "Édition": "de 2001, 18 cm", "Tomes parus en français": "5" },
    { "Série": "GTO", "Éditeur": "Pika", "Édition": "de 2017, 18 cm", "Tomes parus en français": "5" }],
    isbns: [{ "Série": "GTO", "Éditeur": "Pika", "Édition": "de 2017, 18 cm", "Tome": "1", "ISBN": "9782811693558" }] });
  await t.as("authenticated", ALICE);
  await rows(`insert into copy (user_id, volume_id) select '${ALICE}', x.id from ${vol("Bleach", "1,2,3,5")} x`);
});
afterAll(() => t.db.close());

it("range chaque ISBN dans la bonne édition", async () => {
  expect(await rows("select e.name from volume_isbn i join volume v on v.id = i.volume_id join edition e on e.id = v.edition_id")).toEqual([{ name: "de 2017, 18 cm" }]);
});

it("propose le prochain tome à lire, puis avance", async () => {
  expect(await rows("select number::int n, unread, last_read from my_reading")).toEqual([{ n: 1, unread: 4, last_read: null }]);
  await rows(`insert into reading (user_id, volume_id, read_on) select '${ALICE}', x.id, '2026-12-25' from ${vol("Bleach", "1,2,4")} x`);
  expect(await rows("select number::int n, unread, last_read::text from my_reading")).toEqual([{ n: 3, unread: 2, last_read: "2026-12-25" }]);
  expect(await rows("select cardinality(read) n from my_shelf")).toEqual([{ n: 3 }]);
});

it("une série lue sans date est commencée", async () => {
  await rows(`update reading set read_on = null`);
  expect(await rows("select last_read, started from my_reading")).toEqual([{ last_read: null, started: true }]);
});

it("un doublon ne compte pas deux fois à lire", async () => {
  await rows(`insert into copy (user_id, volume_id) select '${ALICE}', x.id from ${vol("Bleach", "5")} x`);
  expect(await rows("select unread from my_reading")).toEqual([{ unread: 2 }]);
});

it("propose le premier trou à acheter, sauf un tome pas encore sorti", async () => {
  expect(await rows("select number::int n, missing, started from my_wants")).toEqual([{ n: 4, missing: 6, started: true }]);
  await t.as("postgres");
  await rows("insert into source (name, kind) values ('t', 'manual') on conflict do nothing");
  await rows(`insert into release_date (volume_id, territory, source_id, released_on) select x.id, 'QC', (select min(id) from source), '2099-01-01' from ${vol("Bleach", "4")} x`);
  await t.as("authenticated", ALICE);
  expect(await rows("select number::int n, missing from my_wants")).toEqual([{ n: 6, missing: 5 }]);
});

it("garde un prêt privé et complet", async () => {
  await rows(`update copy set lent_to = 'Marc', lent_on = '2026-12-01' where id = (select min(id) from copy)`);
  expect(await rows("select title, number::int n, lent_to from my_loans")).toEqual([{ title: "Bleach", n: 1, lent_to: "Marc" }]);
  await expect(rows("update copy set lent_to = null where lent_to is not null")).rejects.toThrow(/lent_both/);
  await t.as("authenticated", BOB);
  for (const v of ["my_loans", "my_reading", "my_wants", "reading"]) expect(await rows(`select * from ${v}`)).toEqual([]);
  await t.as("anon");
  for (const v of ["my_loans", "my_reading", "my_wants"]) await expect(rows(`select * from ${v}`)).rejects.toThrow(/permission denied/);
});

it("donne la date du Québec, pas celle du serveur", () => {
  expect(todayInQuebec(new Date("2026-12-26T03:00:00Z"))).toBe("2026-12-25");
});

it("marque comme lus une plage, une série, puis toute la collection, sans toucher aux dates", async () => {
  await t.as("postgres");
  const own = async (n: string) => Number((await rows(`select count(*) from reading where user_id = '${BOB}' and volume_id in ${vol("Bleach", n)}`))[0]!.count);
  const [{ id }] = await rows("select e.id from edition e join series s on s.id = e.series_id where s.title = 'Bleach'") as [{ id: number }];
  await t.as("authenticated", BOB);
  await rows(`insert into copy (user_id, volume_id) select '${BOB}', x.id from ${vol("Bleach", "1,2,3,4")} x`);
  await rows(`insert into copy (user_id, volume_id) select '${BOB}', x.id from ${vol("Bleach", "1")} x`); // doublon
  await rows(`insert into reading (user_id, volume_id, read_on) select '${BOB}', x.id, '2026-12-01' from ${vol("Bleach", "1")} x`);
  const mark = async (arg: string) => (await rows(`select mark_read(${arg}) n`))[0]!.n;
  expect(await mark(`'[{"edition": ${id}, "from": 1, "to": 2}]'`)).toBe(1);
  expect(await mark(`'[{"edition": ${id}, "from": 9, "to": 10}]'`)).toBe(0); // pas à moi : pas marqués
  expect(await own("1,2,3,4")).toBe(2);
  expect(await mark(`'[{"edition": ${id}}]'`)).toBe(2);
  expect(await mark("")).toBe(0);
  expect(await rows(`select read_on::text from reading where user_id = '${BOB}' and volume_id in ${vol("Bleach", "1")}`)).toEqual([{ read_on: "2026-12-01" }]);
  await t.as("anon");
  await expect(mark("")).rejects.toThrow(/permission denied/);
});
