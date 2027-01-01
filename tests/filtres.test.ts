import { describe, expect, it } from "vitest";
import { authorsOf, nameKey } from "../src/lib/authors";
import { activeOf, facetsOf, filterRows, hrefOf, letterOf, matches, readFilter, type EditionCard } from "../src/lib/filter";
import { byAuthors, type Card } from "../src/lib/suggest";
import { searchKey } from "../src/lib/text";

const card = (id: number, title: string, more: Partial<EditionCard> = {}): EditionCard => ({
  id, title, name: "Simple", status: "ongoing", publisher: "Pika", series_id: id, keys: searchKey(title), audience: "Shōnen", genres: ["Action"],
  origin: null, ended: null, last_year: 2026, volumes: 10, covers: [], authors: [], ...more,
});
const list = [
  card(1, "Bleach", { publisher: "Glénat", authors: ["Tite Kubo"], volumes: 74, status: "finished" }),
  card(2, "Éclat d'âme", { audience: "Seinen", genres: ["Drame", "Tranche de vie"], authors: ["Yuki Kamatani"], volumes: 4, status: "finished" }),
  card(3, "7 Seeds", { audience: null, genres: [], authors: ["Yumi Tamura"] }),
  card(4, "Solo Leveling", { audience: null, origin: "Corée du Sud", publisher: "Delcourt/Tonkam", authors: ["DUBU"] }),
  card(5, "Kaiju n° 8", { publisher: "Crunchyroll Éditions", authors: ["Naoya Matsumoto"] }),
];
const ids = (f: Parameters<typeof matches>[1]) => list.filter((c) => matches(c, f, 2027)).map((c) => c.id);

describe("filtres", () => {
  it("cherche le titre ou l'auteur, mots séparés, sans accents", () => {
    expect(ids({ q: "kaiju 8" })).toEqual([5]);
    expect(ids({ q: "eclat" })).toEqual([2]);
    expect(ids({ q: "kubo tite" })).toEqual([1]);
    expect(ids({ q: "%_" })).toEqual(list.map((c) => c.id)); // aucun mot : rien à chercher
  });
  it("combine lettre, type, genre, auteur, maison, parution, longueur et origine", () => {
    expect(letterOf("Éclat")).toBe("e");
    expect(ids({ lettre: "e" })).toEqual([2]);
    expect(ids({ lettre: "0" })).toEqual([3]);
    expect(ids({ type: "shonen" })).toEqual([1, 5]);
    expect(ids({ type: "shonen", editeur: "glenat" })).toEqual([1]);
    expect(ids({ genre: "tranche-de-vie" })).toEqual([2]);
    expect(ids({ auteur: "Kubo Tite" })).toEqual([1]);
    expect(ids({ editeur: "delcourt-tonkam" })).toEqual([4]);
    expect(ids({ statut: "terminee" })).toEqual([1, 2]);
    expect(ids({ taille: "courte" })).toEqual([2]);
    expect(ids({ taille: "longue" })).toEqual([1]);
    expect(ids({ origine: "coree-du-sud" })).toEqual([4]);
    expect(ids({ type: "josei" })).toEqual([]);
  });
  it("compte les choix avec les autres filtres et garde le choix en cours", () => {
    const f = facetsOf(list, { type: "shonen" }, 2027);
    const of = (field: string) => f.selects.find((s) => s.field === field)!.options.map((o) => [o.name, o.count]);
    expect(of("editeur")).toEqual([["Crunchyroll Éditions", 1], ["Glénat", 1]]);
    expect(of("type")).toEqual([["Seinen", 1], ["Shōnen", 2]]); // on peut changer d'avis
    expect(f.letters).toEqual(["b", "k"]);
    expect(f.authors).toEqual(["Naoya Matsumoto", "Tite Kubo"]);
    expect(facetsOf(list, { type: "shonen", lettre: "e" }, 2027).selects.find((s) => s.field === "type")!.options).toContainEqual({ value: "shonen", name: "Shōnen", count: 0 });
  });
  it("lit et écrit l'adresse, ignore ce qui est vide ou répété", () => {
    const f = readFilter({ q: " nana ", type: "", genre: ["a", "b"], voir: "x" });
    expect(f).toEqual({ q: "nana" });
    expect(hrefOf("/catalogue", { q: "nana", type: "shojo" }, { type: undefined, n: 100 })).toBe("/catalogue?q=nana&n=100");
    expect(hrefOf("/catalogue", {})).toBe("/catalogue");
    const shown = { lettre: "0", type: "shonen", auteur: "Tite Kubo" };
    expect(activeOf(shown, facetsOf(list, shown, 2027)).map((a) => a.name)).toEqual(["Chiffres", "Shōnen", "Tite Kubo"]);
  });
  it("filtre les lignes d'une page, et n'en cache aucune sans filtre", () => {
    const rows = [{ edition_id: 1 }, { edition_id: 2 }, { edition_id: 99 }];
    expect(filterRows(rows, list, {}, 2027)).toHaveLength(3);
    expect(filterRows(rows, list, { type: "shonen" }, 2027)).toEqual([{ edition_id: 1 }]);
  });
});

describe("auteurs", () => {
  it("réunit les graphies et retire traducteurs et studios", () => {
    expect(nameKey("Miura Kentarō")).toBe(nameKey("Kentaro Miura"));
    expect(authorsOf("Berserk", ["Kentaro Mura", "Miura Kentaro", "Kentarō Miura", "Studio Gaga"])).toEqual(["Kentarō Miura"]);
    expect(authorsOf("x", ["Tite Kubo", "Soizic Schoonbroodt", "Kevin Stocker"])).toEqual(["Tite Kubo"]);
    expect(authorsOf("x", ["CLAMP"])).toEqual(["CLAMP"]);
    expect(authorsOf("Chobits", null)).toEqual(["Clamp"]);
    expect(authorsOf("x", [])).toEqual([]);
  });
  it("donne les autres séries du même auteur, pas la série elle-même", () => {
    const c = (series_id: number, authors: string[], volumes = 5): Card => ({ series_id, title: `S${series_id}`, audience: null, genres: [], editions: [series_id], edition_id: series_id, volumes, volume_id: series_id, isbn13: null, authors });
    const cards = [c(1, ["Naoki Urasawa", "Takashi Nagasaki"]), c(2, ["Urasawa Naoki"], 9), c(3, ["Naoki Urasawa", "Takashi Nagasaki"], 3), c(4, ["Autre"])];
    expect(byAuthors(cards, 1).map((m) => m.card.series_id)).toEqual([3, 2]);
    expect(byAuthors(cards, 4)).toEqual([]);
    expect(byAuthors(cards, 404)).toEqual([]);
  });
});
