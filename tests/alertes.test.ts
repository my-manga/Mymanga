import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reasonOf, similar, suggest, type Card } from "@/lib/suggest";
import { importCatalogue } from "../scripts/import-lib";
import { ALICE, BOB, testDb } from "./helpers";

describe("suggestions", () => {
  const card = (series_id: number, title: string, audience: string | null, genres: string[], authors: string[] = [], volumes = 10): Card =>
    ({ series_id, title, audience, genres, authors, volumes, editions: [series_id * 10], edition_id: series_id * 10, volume_id: series_id * 100, isbn13: null });
  const cards = [
    card(1, "Berserk", "Seinen", ["Dark fantasy", "Action"], ["Kentarō Miura"]), card(2, "Claymore", "Shōnen", ["Dark fantasy", "Action"]),
    card(3, "Nana", "Josei", ["Romance", "Drame"]), card(4, "Blue Lock", "Shōnen", ["Sport"]), card(5, "Slam Dunk", "Shōnen", ["Sport", "Comédie"]),
    card(6, "Gigantomachia", "Seinen", [], ["Miura Kentaro"]), card(7, "Mystère complet", "Seinen", []), card(8, "Bagarre", "Shōnen", ["Action"]),
  ];
  const taste = (id: number, stars: number | null = null, owned = 5) => ({ edition_id: id * 10, owned, stars });
  const titles = (s: { card: Card }[]) => s.map((x) => x.card.title);

  it("rapproche par genre rare et par auteur, jamais par le seul public", () => {
    const near = titles(similar(cards, 1));
    expect(near.slice(0, 2).sort()).toEqual(["Claymore", "Gigantomachia"]);
    expect(near).not.toContain("Mystère complet");
  });
  it("part de mes séries, explique pourquoi et respecte ce que j'écarte", () => {
    const list = suggest(cards, [taste(1), taste(4)], []);
    expect(titles(list)).toEqual(expect.arrayContaining(["Claymore", "Slam Dunk"]));
    expect(titles(list)).not.toContain("Berserk");
    expect(reasonOf(list.find((s) => s.card.title === "Slam Dunk")!)).toBe("Proche de Blue Lock : sport");
    expect(reasonOf(list.find((s) => s.card.title === "Gigantomachia")!)).toBe("Miura Kentaro, comme pour Berserk");
    expect(titles(suggest(cards, [taste(4)], [5]))).toEqual([]);
  });
  it("ne se fie pas à une série mal notée", () => {
    expect(suggest(cards, [taste(4, 1)], [])).toEqual([]);
    expect(suggest(cards, [], [])).toEqual([]);
  });
});

describe("alertes", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  const rows = async (sql: string, p?: unknown[]) => (await t.db.query<Record<string, unknown>>(sql, p)).rows;
  const alerts = async () => (await rows("select number::int, kind, fresh from my_alerts order by number")).map((r) => [r.number, r.kind, r.fresh]);
  const day = (n: number) => `((now() at time zone 'America/Toronto')::date + (${n}))`;
  beforeAll(async () => {
    t = await testDb();
    await importCatalogue(t.db, { series: [{ "Série": "Bleach", "Éditeur": "Glénat", "Tomes parus en français": "6" }], isbns: [] });
    await rows("insert into source (name, kind) values ('Test', 'partner')");
    const dated = (n: number, d: number) => rows(`insert into release_date (volume_id, territory, source_id, released_on, confirmed, dated_at) select v.id, 'QC', s.id, ${day(d)}, true, now() - interval '3 days' from volume v, source s where v.number = ${n} and s.name = 'Test'`);
    await dated(2, -5); await dated(3, 20); await dated(4, -200);
    await rows(`insert into volume_isbn (isbn13, volume_id, listed_on, published_year) select '9782344065662', id, ${day(-10)}, extract(year from ${day(-10)}) from volume where number = 5`);
    await rows(`insert into volume_isbn (isbn13, volume_id, listed_on, published_year) select '9782344062814', id, ${day(-10)}, 2005 from volume where number = 6`);
    await t.as("authenticated", ALICE);
    await rows(`insert into follow (user_id, edition_id) select '${ALICE}', id from edition`);
  });
  afterAll(() => t.db.close());

  it("annonce une sortie, une date et une parution, pas les vieux tomes ni les réimpressions", async () => {
    expect(await alerts()).toEqual([[2, "sorti", true], [3, "date", true], [5, "paru", true]]);
  });
  it("se calme une fois vue, et ne recommence que si la date change", async () => {
    await rows(`insert into alert_seen (user_id, seen_at) values ('${ALICE}', now() + interval '1 second')`);
    expect((await alerts()).every((a) => a[2] === false)).toBe(true);
    await rows(`update alert_seen set seen_at = now() - interval '1 hour'`);
    expect((await alerts()).find((a) => a[0] === 5)).toEqual([5, "paru", true]); // ajouté après ma dernière visite
    await t.as("postgres");
    await rows("update release_date set observed_at = now(), released_on = released_on"); // la relecture du robot
    await t.as("authenticated", ALICE);
    expect((await alerts()).find((a) => a[0] === 3)).toEqual([3, "date", false]);
    await t.as("postgres");
    await rows(`update release_date set released_on = released_on + 7 where released_on > ${day(0)}`);
    await t.as("authenticated", ALICE);
    expect((await alerts()).find((a) => a[0] === 3)).toEqual([3, "date", true]);
  });
  it("annonce une seule fois un tome connu au mois, même si le jour arrive ensuite", async () => {
    const one = async () => (await rows("select kind, qc_date_status s, fresh from my_alerts where number = 1"))[0];
    await t.as("postgres");
    await rows(`insert into release_date (volume_id, territory, source_id, released_on, precision, dated_at) select v.id, 'QC', s.id, (date_trunc('month', ${day(0)}) - interval '1 month')::date, 'month', now() - interval '60 days' from volume v, source s where v.number = 1 and s.name = 'Test'`);
    await t.as("authenticated", ALICE);
    await rows("update alert_seen set seen_at = now() - interval '1 second'"); // une heure plus tôt, le 1er du mois, c'était encore le mois d'avant
    expect(await one()).toEqual({ kind: "sorti", s: "month", fresh: false }); // fini avant ma dernière visite
    await rows("update alert_seen set seen_at = '-infinity'");
    expect((await one())!.fresh).toBe(true);
    await rows("update alert_seen set seen_at = now() - interval '1 second'");
    await t.as("postgres");
    await rows("insert into source (name, kind) values ('Librairie', 'partner')");
    await rows(`insert into release_date (volume_id, territory, source_id, released_on) select v.id, 'QC', s.id, (date_trunc('month', ${day(0)}) - interval '5 days')::date from volume v, source s where v.number = 1 and s.name = 'Librairie'`);
    await t.as("authenticated", ALICE);
    expect(await one()).toEqual({ kind: "sorti", s: "announced", fresh: false });
    await t.as("postgres");
    await rows("delete from release_date r using volume v where v.id = r.volume_id and v.number = 1");
    await t.as("authenticated", ALICE);
  });
  it("oublie un tome acheté et une série coupée, et reste privée", async () => {
    await rows(`insert into copy (user_id, volume_id) select '${ALICE}', id from volume where number = 2`);
    expect((await alerts()).map((a) => a[0])).toEqual([3, 5]);
    await rows("update follow set notify = false");
    expect(await alerts()).toEqual([]);
    await rows("update follow set notify = true");
    await t.as("authenticated", BOB);
    expect(await alerts()).toEqual([]);
    expect(await rows("select * from alert_seen")).toEqual([]);
    await expect(rows(`insert into suggestion_hidden (user_id, series_id) select '${ALICE}', id from series`)).rejects.toThrow(/row-level security/);
    await t.as("anon");
    await expect(rows("select * from my_alerts")).rejects.toThrow(/permission denied/);
    expect((await rows("select title, volumes from series_card"))).toEqual([{ title: "Bleach", volumes: 6 }]);
  });
});
