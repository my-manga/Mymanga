import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { endedEditions } from "../scripts/endings-lib";
import { importCatalogue } from "../scripts/import-lib";
import { titleSearch } from "../src/lib/buy";
import { parseCollection } from "../src/lib/collection-csv";
import { testDb } from "./helpers";

describe("fin des séries", () => {
  const row = (fr: string, volumes: string) => ({ fr: { value: fr }, volumes: { value: volumes } });
  it("exige le nombre final de tomes et ignore les écarts de graphie", () => {
    const rows = [row("Jujutsu Kaisen", "30"), row("Kaiju n°8", "16"), row("Soul Eater", "25")];
    expect(endedEditions([{ id: 1, title: "Jujutsu Kaisen", top: 30 }, { id: 2, title: "Kaiju n° 8", top: 16 }, { id: 3, title: "Soul Eater", top: 16 }, { id: 4, title: "Autre", top: 30 }], rows)).toEqual([1, 2]);
  });
});

it("cherche par titre quand l'ISBN manque", () => {
  const url = new URL(titleSearch("Solo Leveling tome 21", "mymanga-20").url);
  expect([url.host, url.searchParams.get("k"), url.searchParams.get("tag")]).toEqual(["www.amazon.ca", "Solo Leveling tome 21 manga français", "mymanga-20"]);
});

it("relit un ancien export dont l'édition portait son format", () =>
  expect(parseCollection('Série,Édition,Tomes possédés\nRave,"de 2024, 21 cm",1-3').entries[0]?.edition).toBe("de 2024"));

describe("base", () => {
  let db: Awaited<ReturnType<typeof testDb>>["db"];
  beforeAll(async () => { ({ db } = await testDb()); }, 60_000);
  afterAll(() => db.close());
  it("retire les traducteurs, garde les auteurs et leur ordre", async () => {
    await importCatalogue(db, { series: [{ "Série": "Dandadan", "Éditeur": "Crunchyroll Éditions", "Tomes parus en français": "2" }] });
    await db.exec("insert into source (name, kind) values ('BnF', 'feed') on conflict do nothing");
    await db.exec(`insert into volume_isbn (isbn13, volume_id, source_id, authors) select '9782820351722', v.id, s.id, '{Yukinobu Tatsu,Sylvain Chollet,Autre}' from volume v, (select id from source order by id limit 1) s where v.number = 2`);
    expect((await db.query("select authors from volume_isbn")).rows).toEqual([{ authors: ["Yukinobu Tatsu", "Autre"] }]);
  });
  it("vérifie une fois par semaine, et rouvre une série qui reçoit un tome", async () => {
    const claim = async () => (await db.query<{ id: number; title: string; top: number }>("select * from claim_endings()")).rows;
    const [first] = await claim();
    expect(first).toMatchObject({ title: "Dandadan", top: 2 });
    expect(await claim()).toEqual([]);
    await db.query("select save_endings($1)", [[first!.id]]);
    const status = async () => (await db.query("select status from edition")).rows[0];
    expect(await status()).toEqual({ status: "finished" });
    await db.query("insert into volume (edition_id, number) values ($1, 3)", [first!.id]);
    expect(await status()).toEqual({ status: "ongoing" });
    await db.exec("select retry_endings()");
    expect(await claim()).toHaveLength(1);
  });
});
