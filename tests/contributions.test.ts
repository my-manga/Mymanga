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
  const withIsbn = (n: number, isbn: string) => rows(`select add_next_volume(${edition}, ${n}, '${isbn}') id`);
  await expect(withIsbn(12, "9781974700523")).rejects.toThrow(/français/);
  expect(await rows(`select 1 from volume where number = 12`)).toEqual([]); // rien n'est ajouté à moitié
  await withIsbn(12, "9782344065662");
  expect(await rows("select isbn13 from best_isbn")).toEqual([{ isbn13: "9782344065662" }]);
  await add(13);
  const later = (isbn: string) => rows(`select add_volume_isbn(${vol}, '${isbn}')`);
  await expect(later("9782344065662")).rejects.toThrow(/déjà pris/);
  await t.as("authenticated", BOB);
  await expect(later("9782344062814")).rejects.toThrow(/refusé/); // pas son tome
  await t.as("authenticated", ALICE);
  await later("9782344062814");
  await expect(later("9782723442275")).rejects.toThrow(/refusé/); // il en a un
  await t.as("postgres");
  // La BnF range le même ISBN au tome 13 : elle a raison, et complète la fiche.
  await rows(`select add_releases('[{"edition": ${edition}, "number": 13, "isbn": "9782344065662", "year": 2026, "price": 7.2, "listed": "2026-11-02"}]')`);
  expect(await rows("select v.number::int n, i.published_year y from volume_isbn i join volume v on v.id = i.volume_id where isbn13 = '9782344065662'")).toEqual([{ n: 13, y: 2026 }]);
  await t.as("authenticated", ALICE);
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
