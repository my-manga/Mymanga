import { afterAll, beforeAll, expect, it } from "vitest";
import { importCatalogue } from "../scripts/import-lib";
import { parseRecords } from "../scripts/bnf-lib";
import { ALICE, BOB, testDb } from "./helpers";

let t: Awaited<ReturnType<typeof testDb>>;
const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const year = (days: number) => ago(days).slice(0, 4);
const isbn = (s: string, n: number, code: string, days: number, y = year(days)) => ({ "Série": s, "Éditeur": "Pika", "Tome": String(n), "ISBN": code, "Année": y, "Entrée BnF": ago(days) });

beforeAll(async () => {
  t = await testDb();
  const series = [["Bleach", "10"], ["Naruto", "5"], ["Vieux", "3"]].map(([s, n]) => ({ "Série": s!, "Éditeur": "Pika", "Tomes parus en français": n! }));
  const isbns = [isbn("Bleach", 8, "9782723470346", 190), isbn("Bleach", 9, "9782344062814", 100), isbn("Bleach", 10, "9782344065662", 10),
    isbn("Naruto", 5, "9782344068922", 30), { ...isbn("Vieux", 3, "9782344071137", 700) }];
  await importCatalogue(t.db, { series, isbns });
  await importCatalogue(t.db, { series, isbns }); // relançable
  await t.db.query("insert into follow (user_id, edition_id) select $1, e.id from edition e join series s on s.id = e.series_id where s.title in ('Bleach', 'Vieux')", [ALICE]);
  await t.db.query("insert into copy (user_id, volume_id) select $1, volume_id from volume_isbn where isbn13 = '9782344065662'", [ALICE]);
});
afterAll(() => t.db.close());

it("liste les tomes arrivés depuis six mois, avec ce que je possède", async () => {
  await t.as("authenticated", ALICE);
  expect(await rows("select title, number::int, owned, followed from new_volumes order by seen_on desc")).toEqual([
    { title: "Bleach", number: 10, owned: true, followed: true },
    { title: "Naruto", number: 5, owned: false, followed: false },
    { title: "Bleach", number: 9, owned: false, followed: true },
  ]);
  await t.as("authenticated", BOB);
  expect((await rows("select 1 from new_volumes where owned or followed")).length).toBe(0);
  await t.as("anon");
  await expect(rows("select * from new_volumes")).rejects.toThrow(/permission denied/);
  // La page publique, elle, ne voit que le catalogue.
  expect(await rows("select title, number::int from new_releases order by seen_on desc")).toEqual([{ title: "Bleach", number: 10 }, { title: "Naruto", number: 5 }, { title: "Bleach", number: 9 }]);
});

it("annonce le tome suivant des séries actives, puis laisse place à ma date", async () => {
  await t.as("authenticated", ALICE);
  const next = await rows("select title, number, expected_on::text as on from my_next");
  expect(next).toEqual([{ title: "Bleach", number: 11, on: ago(10 - 21 - 90) }]); // entrée à la BnF, plus trois semaines, plus un rythme de 90 jours
  const [{ id }] = await rows("select add_next_volume((select edition_id from my_next), 11) id") as [{ id: number }];
  await rows(`insert into release_note values ('${ALICE}', ${id}, '${ago(-60)}')`);
  expect(await rows("select * from my_next")).toEqual([]);
  expect(await rows("select title, number::int, qc_date::text as on, qc_date_status as s, followed from coming_volumes")).toEqual([{ title: "Bleach", number: 11, on: ago(-60), s: "mine", followed: true }]);
  await t.as("authenticated", BOB);
  expect(await rows("select * from coming_volumes")).toEqual([]);
  // Le tome ajouté par Alice reste le prochain pour Bob : pas de saut au 12.
  await rows(`insert into follow (user_id, edition_id) select '${BOB}', edition_id from volume where id = ${id}`);
  expect(await rows("select number from my_next")).toEqual([{ number: 11 }]);
});

it("ma date passée en fait une nouveauté datée d'ici", async () => {
  await t.as("authenticated", ALICE);
  await rows(`update release_note set released_on = '${ago(3)}'`);
  expect((await rows("select number::int, local_date from new_volumes order by seen_on desc"))[0]).toEqual({ number: 11, local_date: true });
});

it("ignore la réimpression d'un vieux tome", async () => {
  await t.as("postgres");
  await rows("update volume_isbn set published_year = 2010 where isbn13 = '9782344068922'");
  expect(await rows("select 1 from new_volumes where title = 'Naruto'")).toEqual([]);
});

it("n'estime que les rythmes fiables", async () => {
  await t.as("postgres");
  const expected = () => rows("select number, expected_on::text as on from expected_next");
  await rows("delete from release_note");
  expect(await expected()).toEqual([{ number: 11, on: ago(10 - 21 - 90) }]);
  // La vraie arrivée au Québec remplace l'entrée à la BnF.
  await rows("insert into source (name, kind) values ('Test', 'web')");
  await rows(`insert into release_date (volume_id, territory, source_id, released_on) select volume_id, 'QC', (select id from source where name = 'Test'), '${ago(4)}' from volume_isbn where isbn13 = '9782344065662'`);
  const gap = Math.round((79 - 4 + 90) / 2);
  expect(await expected()).toEqual([{ number: 11, on: ago(4 - gap) }]);
  // Kana et Glénat déposent par lots : sans vraie date, rien.
  await rows("update publisher set name = 'Kana'");
  expect((await expected()).length).toBe(1);
  await rows("delete from release_date");
  expect(await expected()).toEqual([]);
  await rows("update publisher set name = 'Pika'");
  // Un rythme en dents de scie ne donne rien.
  await rows(`update volume_isbn set listed_on = '${ago(300)}' where isbn13 = '9782723470346'`);
  expect(await expected()).toEqual([]);
  await t.as("anon");
  await expect(expected()).rejects.toThrow(/permission denied/); // réservée aux comptes
});

it("lit la date d'entrée dans la notice", () => {
  const xml = `<srw:searchRetrieveResponse xmlns:srw="x"><srw:numberOfRecords>1</srw:numberOfRecords><srw:records><srw:record><srw:recordData><mxc:record xmlns:mxc="y"><mxc:datafield tag="100"><mxc:subfield code="a">20260320d2026    m  y0frey50      ba</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record></srw:records></srw:searchRetrieveResponse>`;
  expect(parseRecords(xml).records[0]!.listed).toBe("2026-03-20");
});
