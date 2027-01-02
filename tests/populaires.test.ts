import { beforeAll, describe, expect, it } from "vitest";
import { popular, popularTabs } from "@/lib/popular";
import type { Card } from "@/lib/suggest";
import { pair, period } from "../scripts/popularity-lib";
import { matchArticles } from "../scripts/series-lib";
import { testDb } from "./helpers";

const card = (id: number, audience: string | null, genres: string[]): Card => ({ series_id: id, title: `S${id}`, audience, genres, editions: [id], edition_id: id, volumes: 3, volume_id: id, isbn13: null, authors: [] });
const views = (ids: number[]) => ids.map((series_id) => ({ series_id, views: 1000 - series_id, until: "2026-12-31" }));

describe("séries populaires", () => {
  const cards = Array.from({ length: 40 }, (_, i) => card(i + 1, i % 2 ? "Seinen" : "Shōnen", i > 20 ? ["Horreur"] : ["Action"]));
  it("range par consultations et ne montre une série qu'une fois", () => {
    const best = popular(cards, views(cards.map((c) => c.series_id)))!;
    expect(best.top.map((c) => c.series_id)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    const all = [...best.top, ...best.types.flatMap((r) => r.cards), ...best.genres.flatMap((r) => r.cards)].map((c) => c.series_id);
    expect(new Set(all).size).toBe(all.length);
    expect(best.types.map((r) => r.name)).toEqual(["Shōnen", "Seinen"]);
  });
  it("ne classe pas une série sans mesure, et se tait s'il en manque trop", () => {
    expect(popular(cards, views(cards.slice(5).map((c) => c.series_id)))!.top[0]!.series_id).toBe(6);
    expect(popular(cards, views([1, 2, 3]))).toBeNull();
    expect(popular(cards, [])).toBeNull();
  });
  it("remplit les boutons de l'accueil sans répéter le haut du classement ni mettre l'action dans la romance", () => {
    const some = cards.map((c, i) => (i >= 30 ? { ...c, genres: i % 2 ? ["Romance", "Action"] : ["Romance", "Comédie"] } : c));
    const rows = popularTabs(some, views(some.map((c) => c.series_id)));
    expect(rows.map((r) => r.name)).toEqual(["Shōnen", "Seinen", "Romance", "Horreur"]);
    expect(rows.flatMap((r) => r.cards).every((c) => c.series_id > 15)).toBe(true);
    expect(rows[2]!.cards.map((c) => c.series_id)).toEqual([31, 33, 35, 37, 39]);
  });
  it("compte douze mois complets", () => {
    expect(period("2027-01-02")).toEqual({ from: "20260101", to: "20261231" });
    expect(period("2027-03-31")).toEqual({ from: "20260301", to: "20270228" });
  });
  it("donne un article à une seule série", () => {
    expect(pair([{ id: 2, title: "Ippo, saison 2" }, { id: 1, title: "Ippo" }], [{ id: 1, article: "Ippo (manga)" }, { id: 2, article: "Ippo (manga)" }])).toEqual([{ id: 1, article: "Ippo (manga)" }]);
  });
  it("écarte l'article d'un autre auteur", () => {
    const known = [{ s: "q1", k: "name", v: "Monster" }, { s: "q1", k: "author", v: "Naoki Urasawa" }, { s: "q1", k: "article", v: "Monster (manga)" }, { s: "q2", k: "name", v: "Monster" }, { s: "q2", k: "author", v: "Autre Personne" }, { s: "q2", k: "article", v: "Monster (roman)" }];
    expect(matchArticles([{ id: 1, title: "Monster", authors: ["Naoki Urasawa"] }], known)).toEqual([{ id: 1, article: "Monster (manga)" }]);
  });
});

describe("popularité en base", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  beforeAll(async () => {
    t = await testDb();
    await t.db.exec(`insert into series (title, slug, search_key) values ('A', 'a', 'a'), ('B', 'b', 'b');
      insert into series_popularity select id, title, 10, case slug when 'a' then '2020-01-31'::date else date_trunc('month', now() at time zone 'utc')::date - 1 end from series`);
  });
  it("ne redemande que les mois pas encore comptés", async () => {
    expect((await t.db.query<{ article: string }>("select article from due_popularity(5)")).rows).toEqual([{ article: "A" }]);
    await t.db.query(`select save_popularity('[{"series_id": 1, "views": 55}]')`);
    expect((await t.db.query("select * from due_popularity(5)")).rows).toEqual([]);
    expect((await t.db.query("select views from series_popularity order by series_id")).rows).toEqual([{ views: 55 }, { views: 10 }]);
  });
  it("se lit sans compte, mais ne s'écrit pas", async () => {
    await t.as("anon");
    expect((await t.db.query("select * from series_popularity")).rows).toHaveLength(2);
    await expect(t.db.query("update series_popularity set views = 1")).rejects.toThrow();
    await expect(t.db.query("select save_popularity('[]')")).rejects.toThrow();
    await t.as("postgres");
  });
});
