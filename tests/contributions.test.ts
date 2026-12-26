import { afterAll, beforeAll, expect, it } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { ALICE, BOB, testDb } from "./helpers";

let t: Awaited<ReturnType<typeof testDb>>;
let edition: number, vol: number;
const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
const date = async () => (await rows(`select qc_date::text d, qc_date_status s, upcoming u from volume_qc where volume_id = ${vol}`))[0];
const note = (who: string, on: string) => rows(`insert into release_note values ('${who}', ${vol}, '${on}') on conflict (user_id, volume_id) do update set released_on = excluded.released_on`);

beforeAll(async () => {
  t = await testDb();
  await importCatalogue(t.db, { series: [{ "Série": "Bleach", "Éditeur": "Glénat", "Tomes parus en français": "10" }] });
  edition = Number((await rows("select id from edition"))[0]!.id);
  await t.as("authenticated", ALICE);
});
afterAll(() => t.db.close());

it("ajoute seulement le tome suivant, une fois, avec une limite", async () => {
  const add = async (n: number) => Number((await rows(`select add_next_volume(${edition}, ${n}) id`))[0]!.id);
  await expect(add(12)).rejects.toThrow(/inattendu/);
  vol = await add(11);
  expect(await add(11)).toBe(vol);
  await add(12); await add(13);
  await expect(add(14)).rejects.toThrow(/limite/);
  await expect(rows(`insert into volume (edition_id, number) values (${edition}, 99)`)).rejects.toThrow(/permission denied/);
});

it("montre ma date à moi seul, puis à tous quand deux personnes concordent", async () => {
  await note(ALICE, "2099-03-01");
  expect(await date()).toEqual({ d: "2099-03-01", s: "mine", u: true });
  await t.as("authenticated", BOB);
  expect(await date()).toMatchObject({ d: null, s: "unknown" });
  expect(await rows("select * from release_note")).toEqual([]);
  await expect(note(ALICE, "2099-01-01")).rejects.toThrow(/row-level security/);
  await note(BOB, "2099-03-01");
  await t.as("anon");
  expect(await date()).toEqual({ d: "2099-03-01", s: "announced", u: true });
  await t.as("authenticated", BOB);
  await note(BOB, "2099-04-01"); // désaccord : la date commune disparaît
  await t.as("anon");
  expect(await date()).toMatchObject({ s: "unknown" });
});

it("laisse une date confirmée passer avant la mienne", async () => {
  await t.as("postgres");
  await rows(`insert into release_date (volume_id, territory, source_id, released_on, confirmed) values (${vol}, 'QC', (select id from source where name = 'Import CSV'), '2026-01-05', true)`);
  await t.as("authenticated", ALICE);
  expect(await date()).toMatchObject({ d: "2026-01-05", s: "confirmed" });
});

it("note une série demandée sans la montrer aux autres", async () => {
  await rows("select request_series('Sword Art Online')"); await rows("select request_series('Sword Art Online')");
  await expect(rows("select * from series_request")).rejects.toThrow(/permission denied/);
  await expect(rows("select request_series('x')")).rejects.toThrow();
  await t.as("anon");
  await expect(rows("select request_series('Bleach')")).rejects.toThrow(/permission denied/);
  await t.as("postgres");
  expect(await rows("select title from series_request")).toEqual([{ title: "Sword Art Online" }]);
});

it("survit à la suppression d'un compte", async () => {
  await rows(`delete from auth.users where id = '${ALICE}'`);
  expect(await rows("select count(*)::int n, count(user_id)::int u from volume_added")).toEqual([{ n: 3, u: 0 }]);
  await rows(`delete from volume where id = ${vol}`); // un tome inventé se retire même avec des dates notées
});
