import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readCsv } from "@/lib/csv";
import { importCatalogue, type Report } from "../scripts/import-lib";
import { ALICE, BOB, testDb } from "./helpers";

const SERIES = readCsv(`Série,Éditeur,Tomes parus en français,Tomes possédés (à entrer),Statut de la série
One Piece,Glénat,114,"1 à 49, 88 à 110",En cours
The Promised Neverland,Kazé,20,,Terminée
Kaiju n° 8,Crunchyroll Éditions (ex-Kazé),16,1-99,Terminée
Sword Art Online,Ototo,,,`, ["Série"]);
const VOLUMES = readCsv(`Série,Éditeur,Tome,Sortie France,Sortie Québec,Prix QC ($ CA),ISBN,Lien d'achat
One Piece,Glénat,110,2025-09-27,2025-11-03,,9782344062814,https://www.leslibraires.ca/livres/x-9782344062814.html
One Piece,Glénat,115,2099-04-07,,,,
Kaiju n° 8,Kazé,15,2025-09-17,2025-11-10,,9782820351821,https://exemple.com/x
L'atelier des sorciers,Pika,13,2024-10-16,2024-12,14.95 $,9782811693558,https://www.archambault.ca/x`, ["Tome"]);

let t: Awaited<ReturnType<typeof testDb>>;
let first: Report;
const rows = async (sql: string) => (await t.db.query<Record<string, unknown>>(sql)).rows;
const count = async (table: string) => Number((await rows(`select count(*) n from ${table}`))[0]!.n);

beforeAll(async () => {
  t = await testDb();
  first = await importCatalogue(t.db, { series: SERIES, volumes: VOLUMES, userEmail: "Alice@example.com" });
});
afterAll(() => t.db.close());

describe("import", () => {
  it("importe et signale ce qui cloche", () => {
    expect(first).toMatchObject({ series: 3, volumes: 150, dates: 7, offers: 2, copies: 72 + 16 });
    expect(first.warnings).toHaveLength(3); // SAO sans total, Kaiju au-delà de 16, librairie inconnue
  });
  it("rattache Kazé à Crunchyroll", async () => {
    expect(await rows("select aliases from publisher where name = 'Crunchyroll Éditions'")).toEqual([{ aliases: ["Kazé"] }]);
    expect(await rows("select 1 from publisher where name = 'Kazé'")).toEqual([]);
  });
  it("se relance sans doublon", async () => {
    const tables = ["publisher", "series", "edition", "volume", "release_date", "offer", "copy", "follow"];
    const before = await Promise.all(tables.map(count));
    const again = await importCatalogue(t.db, { series: SERIES, volumes: VOLUMES, userEmail: "alice@example.com" });
    expect(again).toMatchObject({ volumes: 0, copies: 0 });
    expect(await Promise.all(tables.map(count))).toEqual(before);
  });
  it("refuse un ISBN dont la clé est fausse", async () => {
    await expect(rows("insert into volume_isbn values ('9782344062815', 1)")).rejects.toThrow();
  });
});

describe("dates au Québec", () => {
  it("distingue confirmé, au mois, estimé et inconnu", async () => {
    expect(await rows(`select s.title, v.number::int n, q.qc_date::text d, q.qc_date_status st, q.upcoming u
      from volume_qc q join volume v on v.id = q.volume_id join edition e on e.id = v.edition_id join series s on s.id = e.series_id
      where v.number in (13, 110, 115) and s.title in ('One Piece', 'L''atelier des sorciers') order by 1, 2`)).toEqual([
      { title: "L'atelier des sorciers", n: 13, d: "2024-12-01", st: "month", u: false },
      { title: "One Piece", n: 13, d: null, st: "unknown", u: false },
      { title: "One Piece", n: 110, d: "2025-11-03", st: "confirmed", u: false },
      { title: "One Piece", n: 115, d: "2099-05-23", st: "estimated", u: true }, // médiane de 37 et 54 jours
    ]);
  });
});

describe("droits d'accès", () => {
  it("montre à chacun sa seule collection", async () => {
    await t.as("authenticated", ALICE);
    const shelf = (await rows("select * from my_shelf where title = 'One Piece'"))[0] as { numbers: unknown[]; owned: unknown[]; upcoming: unknown[] };
    expect([shelf.numbers.length, shelf.owned.length, shelf.upcoming.map(Number)]).toEqual([115, 72, [115]]);
    await t.as("authenticated", BOB);
    for (const v of ["copy", "follow", "my_shelf", "my_missing"]) expect(await count(v)).toBe(0);
    await expect(rows(`insert into copy (user_id, volume_id) values ('${ALICE}', 1)`)).rejects.toThrow(/row-level security/);
    await t.as("postgres");
  });
  it("suit la série dès qu'un tome y est ajouté", async () => {
    await t.as("authenticated", BOB);
    await rows(`insert into copy (user_id, volume_id) select '${BOB}', v.id from volume v join edition e on e.id = v.edition_id
      join series s on s.id = e.series_id where s.title = 'One Piece' and v.number in (1, 2)`);
    expect(await rows("select title, cardinality(owned) n from my_shelf")).toEqual([{ title: "One Piece", n: 2 }]);
    await t.as("postgres");
  });
  it("garde le catalogue en lecture seule et la collection fermée aux visiteurs", async () => {
    await t.as("authenticated", BOB);
    await expect(rows("delete from series")).rejects.toThrow(/permission denied/);
    await expect(rows("select * from isbn_miss")).rejects.toThrow(/permission denied/);
    await t.as("anon");
    expect(await count("volume_qc")).toBeGreaterThan(0);
    for (const v of ["copy", "my_shelf", "my_missing"]) await expect(count(v)).rejects.toThrow(/permission denied/);
    await t.as("postgres");
  });
});

describe("scan", () => {
  const find = (isbn: string) => rows(`select title, number::float n, owned from find_isbn('${isbn}')`);
  it("reconnaît un ISBN du catalogue et dit si le tome est possédé", async () => {
    await t.as("authenticated", ALICE);
    expect(await find("9782344062814")).toEqual([{ title: "One Piece", n: 110, owned: true }]);
    await t.as("authenticated", BOB);
    expect(await find("9782344062814")).toEqual([{ title: "One Piece", n: 110, owned: false }]);
    await t.as("postgres");
  });
  it("garde les associations privées et compte les inconnus", async () => {
    const isbn = "9782070368228";
    await t.as("authenticated", ALICE);
    expect(await find(isbn)).toEqual([]);
    await rows(`select report_isbn_miss('${isbn}'), report_isbn_miss('${isbn}')`);
    await expect(rows("select report_isbn_miss('9782070368229')")).rejects.toThrow();
    await rows(`insert into isbn_link select '${ALICE}', '${isbn}', id from volume where number = 3 limit 1`);
    expect(await find(isbn)).toHaveLength(1);
    await t.as("authenticated", BOB);
    expect(await find(isbn)).toEqual([]);
    await t.as("anon");
    await expect(find(isbn)).rejects.toThrow(/permission denied/);
    await expect(rows(`select report_isbn_miss('${isbn}')`)).rejects.toThrow(/permission denied/);
    await t.as("postgres");
    expect(await rows("select isbn13, hits from isbn_miss")).toEqual([{ isbn13: isbn, hits: 2 }]);
  });
});
