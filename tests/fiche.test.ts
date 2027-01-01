import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BnfRecord } from "../scripts/bnf-lib";
import { parseRecords } from "../scripts/bnf-lib";
import { coverHashes, looksLikeCover, webpSize } from "../scripts/covers-lib";
import { importCatalogue } from "../scripts/import-lib";
import { detailsOf, findReleases, nextNumbers, type Known } from "../scripts/releases-lib";
import { toIsbn10, toIsbn13 } from "../src/lib/isbn";
import { neighbours, standing } from "../src/lib/volume";
import { ALICE, BOB, testDb } from "./helpers";

const rec = (over: Partial<BnfRecord>): BnfRecord =>
  ({ setId: null, setTitle: "Bleach", number: 11, isbns: ["9782344071137"], publisher: "glenat", price: 7.2, height: "18 cm", year: 2026, listed: "2026-12-01", french: true, ...over });
const known = (over: Partial<Known> = {}): Known => ({ id: 1, title: "Bleach", publisher: "Glénat", top: 10, with_isbn: [7, 8, 10], price: 7.2, ...over });

describe("nouveaux tomes", () => {
  const found = (rs: BnfRecord[], es = [known()]) => findReleases(rs, es, 2025).map((r) => [r.edition, r.number, r.isbn]);

  it("cherche les prochains tomes et les trous récents", () => expect(nextNumbers(known())).toEqual([9, 11, 12, 13]));
  it("prend le tome suivant et laisse le reste", () => {
    expect(found([rec({})])).toEqual([[1, 11, "9782344071137"]]);
    for (const wrong of [{ number: 10 }, { number: 20 }, { number: null }, { year: 2010 }, { price: 19.9 }, { publisher: "pika" }, { setTitle: "Bleach, le roman" }, { french: false }]) expect(found([rec(wrong)])).toEqual([]);
  });
  it("entre la version simple et le collector, garde le prix habituel; sans prix pour trancher, rien", () => {
    const other = { isbns: ["9782344065662"], price: 7.99 };
    expect(found([rec(other), rec({})])).toEqual([[1, 11, "9782344071137"]]);
    expect(found([rec({ ...other, price: null }), rec({ price: null })])).toEqual([]);
  });
  it("ne mêle pas deux éditions du même titre", () => {
    expect(found([rec({ price: null })], [known(), known({ id: 2 })])).toEqual([]);
    const boruto = [known({ title: "Boruto" }), known({ id: 2, title: "Boruto - Two Blue Vortex" })];
    expect(found([rec({ setTitle: "Boruto", subtitle: "two blue vortex" })], boruto)).toEqual([[2, 11, "9782344071137"]]);
    expect(found([rec({ setTitle: "Boruto", subtitle: "" })], boruto)).toEqual([[1, 11, "9782344071137"]]);
  });
});

it("lit les auteurs, les pages, le format et l'âge d'une notice, sans le traducteur", () => {
  const field = (tag: string, ...subs: [string, string][]) => `<datafield tag="${tag}">${subs.map(([c, t]) => `<subfield code="${c}">${t}</subfield>`).join("")}</datafield>`;
  const xml = `<searchRetrieveResponse><numberOfRecords>1</numberOfRecords><records><record><recordData><record>
    ${field("073", ["a", "9782344071137"])}${field("200", ["a", "Bleach"], ["h", "11"])}${field("215", ["a", "1 vol. (190 p.)"], ["d", "18 cm"])}${field("333", ["a", "À partir de 13 ans"])}
    ${field("700", ["a", "Kubo"], ["b", "Tite"], ["4", "070"])}${field("702", ["a", "Dupont"], ["b", "Anne"], ["4", "730"])}
  </record></recordData></record></records></searchRetrieveResponse>`;
  expect(detailsOf(parseRecords(xml).records, ["9782344071137", "9782344065662"])).toEqual([{ isbn: "9782344071137", pages: 190, height: 18, authors: ["Tite Kubo"], age: 13, summary: null }]);
});

it("retrouve l'ancien ISBN d'un vieux tome", () => {
  expect(["9782723434805", "9782723446297", "9791032723821"].map(toIsbn10)).toEqual(["272343480X", "2723446298", null]);
  expect(toIsbn13("272343480X")).toBe("9782723434805");
});

it("ne prend chez Inventaire que de vraies couvertures", () => {
  const cover = "9190c3918da026026f647b69157afdbeb90f7fef";
  expect(coverHashes(["9782723448147", "9782505067436", "9782871294429"], {
    entities: { "inv:1": { image: { url: `/img/entities/${cover}` } }, "isbn:9782505067436": { image: { url: "https://ailleurs.example/x.jpg" } } },
    redirects: { "isbn:9782723448147": "inv:1" },
  })).toEqual([{ isbn: "9782723448147", cover }]);
  // En-têtes de deux vraies images : un tome de Berserk, et une image en largeur.
  const head = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
  const [book, wide] = ["52494646969300005745425056503820 8a93000010780 19d012a4a01c2013e69", "524946466ebe000057454250565038 2062be0000b0fa019d012af40170013e6d"].map((h) => webpSize(head(h.replaceAll(" ", ""))));
  expect([book, wide, webpSize(new Uint8Array(40))]).toEqual([{ width: 330, height: 450 }, { width: 500, height: 368 }, null]);
  expect([book!, wide!, null].map(looksLikeCover)).toEqual([true, false, false]);
});

describe("place du tome dans la série", () => {
  const series = Array.from({ length: 33 }, (_, i) => ({ id: i + 1, number: i + 1, owned: i < 12 }));
  const say = (id: number, over = {}) => standing({ volume: { id, number: id }, series, visitor: false, upcoming: false, ...over });
  it("mène au tome d'avant et d'après, même aux bouts", () => {
    const ids = (id: number) => { const n = neighbours(series, id); return [n.previous?.id, n.next?.id, n.ribbon[0]!.id, n.ribbon.length]; };
    expect(ids(1)).toEqual([undefined, 2, 1, 10]);
    expect(ids(20)).toEqual([19, 21, 19, 10]);
    expect(ids(33)).toEqual([32, undefined, 29, 5]);
  });
  it("dit la prochaine étape", () => {
    expect(say(13)).toBe("C'est le prochain de ta série");
    expect(say(20)).toBe("Un des 21 tomes qui te manquent");
    expect(say(13, { series: series.map((s) => ({ ...s, upcoming: s.id > 13 })) })).toBe("C'est le seul qui te manque"); // un tome à venir ne manque pas
    expect(say(20, { ordered: true, upcoming: true })).toBe("Tu l'as déjà commandé");
    expect(say(20, { series: series.map((s) => ({ ...s, ordered: s.id === 13 })) })).toBe("Un des 20 tomes qui te manquent");
    expect(say(1, { series: series.map((s) => ({ ...s, owned: false })) })).toBe("Commence la série ici");
    expect(say(33, { series: series.map((s) => ({ ...s, owned: s.id !== 33 })) })).toBe("C'est le seul qui te manque");
    expect(say(5, { volume: { id: 5, number: 5, copy: [{ lent_to: "Léa" }] } })).toBe("Prêté à Léa");
    expect(say(20, { visitor: true })).toBe("Tu l'as dans ta bibliothèque?");
  });
});

describe("base", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string, params: unknown[] = []) => (await t.db.query<Record<string, unknown>>(sql, params)).rows;
  beforeAll(async () => {
    t = await testDb();
    const year = String(new Date().getFullYear());
    await importCatalogue(t.db, {
      series: [["Bleach", "10"], ["Vieux", "3"]].map(([s, n]) => ({ "Série": s!, "Éditeur": "Glénat", "Tomes parus en français": n! })),
      isbns: [["Bleach", "9", "9782344062814", year], ["Bleach", "10", "9782344065662", year], ["Vieux", "3", "9782723470346", "2005"]].map(([s, n, i, y]) => ({ "Série": s!, "Éditeur": "Glénat", Tome: n!, ISBN: i!, "Année": y!, "Prix France": "7.2" })),
    });
    await t.db.exec("grant usage on schema public to service_role; set role service_role");
  });
  afterAll(() => t.db.close());

  it("réserve une fois par jour les séries qui paraissent encore", async () => {
    expect(await rows("select title, publisher, top, with_isbn, price::float from claim_editions(10)")).toEqual([{ title: "Bleach", publisher: "Glénat", top: 10, with_isbn: [9, 10], price: 7.2 }]);
    expect(await rows("select * from claim_editions(10)")).toEqual([]);
  });

  it("ajoute un tome une seule fois et comble celui d'avant", async () => {
    await t.db.exec("reset role");
    const [{ id }] = (await rows("select e.id from edition e join series s on s.id = e.series_id where s.title = 'Bleach'")) as [{ id: number }];
    await t.db.exec("set role service_role");
    const add = async () => (await rows("select add_releases($1) as n", [JSON.stringify([{ edition: id, number: 12, isbn: "9782344071137", year: 2026, price: 7.2, listed: "2026-12-01" }])]))[0]!.n;
    expect([await add(), await add()]).toEqual([1, 0]);
    await t.db.exec("reset role");
    expect((await rows("select max(number)::int as top, count(*)::int as n from volume where edition_id = $1", [id]))[0]).toEqual({ top: 12, n: 12 });
  });

  it("complète les fiches sans jamais effacer une information", async () => {
    await t.db.exec("set role service_role");
    expect((await rows("select * from claim_isbns(60)")).length).toBe(4);
    expect(await rows("select * from claim_isbns(60)")).toEqual([]);
    const save = (o: object) => rows("select save_details($1)", [JSON.stringify([{ isbn: "9782344071137", ...o }])]);
    await save({ pages: 190, height: 18, authors: ["Tite Kubo"], age: null });
    await save({ pages: null, height: null, authors: null, age: 13 });
    await t.db.exec("reset role");
    expect(await rows("select pages, height_cm, authors, min_age from volume_isbn where isbn13 = '9782344071137'")).toEqual([{ pages: 190, height_cm: 18, authors: ["Tite Kubo"], min_age: 13 }]);
  });

  it("cherche une couverture une fois, et réessaie si la source était en panne", async () => {
    await t.db.exec("set role service_role");
    const claim = async () => (await rows("select * from claim_covers(60)")).length;
    expect([await claim(), await claim()]).toEqual([4, 0]);
    expect(await rows("select save_covers($1) as n", [JSON.stringify([{ isbn: "9782344071137", cover: "a".repeat(40) }, { isbn: "9782344065662", cover: null }])])).toEqual([{ n: 1 }]);
    await t.db.exec("reset role; update volume_isbn set cover_tried_at = cover_tried_at - interval '1 day' - interval '1 minute'; set role service_role");
    expect(await rows("select * from claim_covers(60)")).toEqual([{ claim_covers: "9782344065662" }]);
    await t.db.exec("reset role");
  });

  it("garde les notes privées et le serveur hors de portée", async () => {
    const [{ id }] = (await rows("select min(id) as id from volume")) as [{ id: number }];
    await t.as("authenticated", ALICE);
    await rows("insert into rating values ($1, $2, 4)", [ALICE, id]);
    await expect(rows("update rating set stars = 6")).rejects.toThrow();
    await t.as("authenticated", BOB);
    expect(await rows("select * from rating")).toEqual([]);
    for (const role of ["anon", "authenticated"] as const) {
      await t.as(role, role === "anon" ? "" : BOB);
      for (const sql of ["select * from claim_editions(1)", "select add_releases('[]')", "select * from claim_isbns(1)", "select save_details('[]')", "select * from claim_covers(1)", "select save_covers('[]')", "select * from edition_check"]) await expect(rows(sql)).rejects.toThrow(/permission denied/);
    }
  });
});
