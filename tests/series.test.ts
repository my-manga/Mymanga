import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { statusLabel, span, wishesOf } from "@/lib/series";
import { tidySummary } from "../scripts/bnf-lib";
import { importCatalogue } from "../scripts/import-lib";
import { matchSeries } from "../scripts/series-lib";
import { ALICE, BOB, testDb } from "./helpers";

describe("Wikidata", () => {
  const f = (s: string, facts: Record<string, string[]>) => Object.entries(facts).flatMap(([k, vs]) => vs.map((v) => ({ s, k, v })));
  const known = [
    ...f("berserk", { name: ["Berserk"], type: ["x/Q8274"], author: ["Kentarō Miura"], genre: ["dark fantasy", "manga et animé de fantasy", "hentai"], audience: ["seinen"], start: ["1989"] }),
    ...f("doubt1", { name: ["Doubt"], type: ["x/Q8274"], author: ["Yoshiki Tonogai"], audience: ["shōnen"], start: ["2007"], end: ["2009"] }),
    ...f("doubt2", { name: ["Doubt"], type: ["x/Q8274"], author: ["Kaneyoshi Izumi"], audience: ["shōjo"] }),
    ...f("roman", { name: ["Mushoku Tensei"], type: ["x/Q747381"], genre: ["isekai"], start: ["2012"] }),
    ...f("autre", { name: ["Carnage"], type: ["x/Q8274"], author: ["Quelqu'un d'autre"], audience: ["josei"] }),
    ...f("solo", { name: ["Solo Leveling"], type: ["x/Q74262765"] }),
  ];
  const match = (title: string, authors: string[] = []) => matchSeries([{ id: 1, title, authors }], known)[0];

  it("lit le type, les genres et les années", () => {
    expect(match("Berserk", ["Miura Kentaro"])).toEqual({ id: 1, audience: "Seinen", genres: ["Dark fantasy"], started: 1989, ended: null, origin: null });
    expect(match("Solo Leveling")).toMatchObject({ origin: "Corée du Sud", started: null });
  });
  it("départage deux séries du même nom par l'auteur, sinon s'abstient", () => {
    expect(match("Doubt", ["Yoshiki Tonogai"])).toMatchObject({ audience: "Shōnen", started: 2007, ended: 2009 });
    expect(match("Doubt")).toBeUndefined();
    expect(match("Carnage", ["Shōhei Manabe"])).toBeUndefined();
  });
  it("ne prend pas les dates du roman, et rattache une saison à sa série", () => {
    expect(match("Mushoku Tensei")).toMatchObject({ genres: ["Isekai"], started: null });
    expect(match("Berserk, saison 2", ["Kentaro Miura"])?.started).toBe(1989);
  });
});

it("accorde le titre du partage", () => expect(["Marie", "Élise", "Alex"].map(wishesOf)).toEqual(["Les envies de Marie", "Les envies d'Élise", "Les envies d'Alex"]));

it("nettoie le résumé de l'éditeur", () => {
  expect(tidySummary("<p>Votre épicier est un assassin.Shin affronte un ennemi !Que faire ?</p>")).toBe("Votre épicier est un assassin. Shin affronte un ennemi ! Que faire ?");
  // Notice 9782820300348 et 9782344006603, telles que la BnF les donne.
  expect(tidySummary("Denji doit choisir son camp&C est alors qu il assiste à l activation du mécanisme, une fois pour toutes&")).toBe("Denji doit choisir son camp… C'est alors qu'il assiste à l'activation du mécanisme, une fois pour toutes…");
  expect(tidySummary("L aventure placée au cSur du récit, d une sSur, une Suvre de l auteur, aujourd hui rare. Il y a quelqu un")).toBe("L'aventure placée au cœur du récit, d'une sœur, une œuvre de l'auteur, aujourd'hui rare. Il y a quelqu'un");
  expect(tidySummary("En 1984&comma; commençait la guerre &excl; Un samourai&#776; japonais, un chef-d Suvre")).toBe("En 1984, commençait la guerre ! Un samouraï japonais, un chef-d'œuvre");
  const fine = "L est un détective de classe S et rival de Light, N aussi. La guilde Fire & Flame attend une suite attendueSur la planète. A t il menti ?";
  expect(tidySummary(fine)).toBe(fine);
  expect(tidySummary("Manga.")).toBeNull();
  expect(tidySummary(undefined)).toBeNull();
  const long = tidySummary("Une phrase assez longue pour compter ici. ".repeat(60))!;
  expect(long.length <= 1500 && long.endsWith(".")).toBe(true);
});

it("ne dit « en cours » que d'une série active", () => {
  expect(statusLabel("finished", 2020, 2019, 2026)).toBe("Terminée");
  expect(statusLabel("ongoing", 2025, null, 2026)).toBe("En cours");
  expect(statusLabel("ongoing", 2012, 1990, 2026)).toBe("Terminée à l'origine");
  expect(statusLabel("ongoing", 2018, null, 2026, 1)).toBe("Un seul tome paru");
  expect(statusLabel("ongoing", 2018, null, 2026)).toBe("Aucun nouveau tome depuis 2018");
  expect([span(2018, null, true), span(1997, 2002), span(2006, 2006), span(null, 2006)]).toEqual(["Depuis 2018", "1997 à 2002", "2006", null]);
});

describe("base", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string, p?: unknown[]) => (await t.db.query<Record<string, unknown>>(sql, p)).rows;
  beforeAll(async () => {
    t = await testDb();
    const isbn = (n: number, code: string, y: string) => ({ "Série": "Bleach", "Éditeur": "Glénat", "Tome": String(n), "ISBN": code, "Année": y, "Entrée BnF": `${y}-01-05` });
    await importCatalogue(t.db, { series: [{ "Série": "Bleach", "Éditeur": "Glénat", "Tomes parus en français": "3" }], isbns: [isbn(1, "9782723470346", "2003"), isbn(2, "9782344062814", "2004"), isbn(3, "9782344065662", "2005")] });
  });
  afterAll(() => t.db.close());

  it("relit d'abord le premier tome, puis présente la série par lui seul", async () => {
    await t.as("postgres");
    expect((await rows("select claim_isbns(1) as i"))[0]!.i).toBe("9782723470346");
    await rows("select save_details($1)", [JSON.stringify([{ isbn: "9782344062814", summary: "La suite, qui en dit trop." }])]);
    const story = () => rows("select summary, from_publisher, first_year::int, last_year::int from edition_story");
    expect(await story()).toEqual([{ summary: null, from_publisher: false, first_year: 2003, last_year: 2005 }]);
    await rows("update series set summary = 'Notre présentation'");
    expect(await story()).toMatchObject([{ summary: "Notre présentation", from_publisher: false }]);
    await rows("select save_details($1)", [JSON.stringify([{ isbn: "9782723470346", summary: "Ichigo voit les fantômes." }])]);
    await rows("select save_details($1)", [JSON.stringify([{ isbn: "9782723470346", summary: null }])]); // une notice vide n'efface rien
    await t.as("anon");
    expect(await story()).toMatchObject([{ summary: "Ichigo voit les fantômes.", from_publisher: true }]);
  });

  it("complète les séries une fois par semaine, sans rien effacer", async () => {
    await t.as("postgres");
    const [s] = await rows("select * from claim_series()");
    expect(s).toMatchObject({ title: "Bleach", authors: [] });
    expect(await rows("select * from claim_series()")).toEqual([]);
    await rows("select save_series($1)", [JSON.stringify([{ id: s!.id, audience: "Shōnen", genres: ["Action"], started: 2001, ended: 2016 }])]);
    await rows("select save_series($1)", [JSON.stringify([{ id: s!.id, audience: null, genres: [], started: null, ended: null }])]);
    expect(await rows("select audience, genres, started::int, ended::int from series")).toEqual([{ audience: "Shōnen", genres: ["Action"], started: 2001, ended: 2016 }]);
    for (const role of ["anon", "authenticated"] as const) {
      await t.as(role, ALICE);
      for (const sql of ["select * from claim_series()", "select save_series('[]')", "select retry_series()"]) await expect(rows(sql)).rejects.toThrow(/permission denied/);
    }
  });

  it("garde mes envies pour moi, et retire un tome acheté", async () => {
    await t.as("authenticated", ALICE);
    await rows(`insert into wish (user_id, volume_id) select '${ALICE}', id from volume`);
    expect(await rows("select number::int from my_wishes order by number")).toEqual([{ number: 1 }, { number: 2 }, { number: 3 }]);
    await rows(`insert into copy (user_id, volume_id) select '${ALICE}', id from volume where number = 1`);
    expect((await rows("select 1 from my_wishes")).length).toBe(2);
    await expect(rows(`insert into wish (user_id, volume_id) select '${BOB}', id from volume`)).rejects.toThrow(/row-level security/);
    await t.as("authenticated", BOB);
    expect(await rows("select * from my_wishes")).toEqual([]);
    await t.as("anon");
    await expect(rows("select * from my_wishes")).rejects.toThrow(/permission denied/);
  });

  it("partage mes envies par un lien secret, et rien d'autre", async () => {
    await t.as("authenticated", ALICE);
    const [mine] = await rows(`insert into wish_share (user_id, name) values ('${ALICE}', 'Alice') returning token`);
    await expect(rows(`update wish_share set token = '${ALICE}'`)).rejects.toThrow(/permission denied/);
    await t.as("authenticated", BOB);
    expect(await rows("select * from wish_share")).toEqual([]);
    await t.as("anon");
    await expect(rows("select * from wish_share")).rejects.toThrow(/permission denied/);
    const open = async (token: unknown) => (await rows("select shared_wishes($1) as s", [token]))[0]!.s as { name: string; wishes: object[] } | null;
    const seen = (await open(mine!.token))!;
    expect([seen.name, seen.wishes.length]).toEqual(["Alice", 2]); // le tome acheté n'y est plus
    expect(Object.keys(seen.wishes[0]!).sort()).toEqual(["edition_id", "edition_name", "isbn13", "label", "number", "price_cents", "price_from", "title", "variant_id", "variant_name", "volume_id"]);
    expect(await open(BOB)).toBeNull();
    await t.as("authenticated", ALICE);
    await rows("delete from wish_share");
    await t.as("anon");
    expect(await open(mine!.token)).toBeNull();
  });
});
