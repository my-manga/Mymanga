import { describe, expect, it } from "vitest";
import { parseRecords, type BnfRecord } from "../scripts/bnf-lib";
import { buildEdition, parsePicks } from "../scripts/editions-lib";
import { discover, discoverEditions, publisherName } from "../scripts/discover-lib";

let n = 0;
const rec = (setId: string | null, number: number, over: Partial<BnfRecord> = {}): BnfRecord => ({
  setId, setTitle: "Bleach", number, isbns: [`isbn${n++}`], publisher: "glenat", price: 7, height: "18 cm", year: 2010, listed: null, french: true, ...over });
const set = (id: string, from: number, to: number, over = {}) => Array.from({ length: to - from + 1 }, (_, i) => rec(id, from + i, over));

describe("découverte d'une série à la BnF", () => {
  it("trouve l'éditeur et le nombre de tomes", () => {
    expect(discover("Bleach", set("A", 1, 20))).toMatchObject({ ok: true, publisher: "Glénat", count: 20, found: 20 });
  });
  it("tolère quelques trous, mais écarte un numéro aberrant", () => {
    const records = [...set("A", 1, 20).filter((r) => r.number !== 7), rec("A", 200)];
    expect(discover("Bleach", records)).toMatchObject({ ok: true, count: 20, found: 19 });
  });
  it("refuse dans le doute", () => {
    expect(discover("Bleach", [])).toMatchObject({ ok: false });
    expect(discover("Bleach", set("A", 1, 1)).ok).toBe(false);
    expect(discover("Bleach", [...set("A", 1, 10), ...set("B", 1, 9)])).toMatchObject({ ok: false, reason: expect.stringMatching(/semblables/) });
    expect(discover("Bleach", set("A", 1, 10, { publisher: "pocket jeunesse" })).ok).toBe(false);
    expect(discover("Bleach", set("A", 1, 10, { setTitle: "Bleach, le roman" })).ok).toBe(false);
  });
  it("sépare les éditions au lieu de refuser la série", () => {
    const names = (rs: BnfRecord[]) => discoverEditions("Bleach", rs).map((e) => [e.name, e.publisher, e.count]);
    const old = set("A", 1, 25, { year: 2001 }), recent = set("B", 1, 25, { year: 2017 });
    expect(names([...old, ...recent]).toSorted()).toEqual([["de 2001", "Glénat", 25], ["de 2017", "Glénat", 25]]);
    // L'édition courante reste « Simple »; une réimpression partielle ne compte pas, un grand format oui.
    expect(names([...old, ...set("C", 1, 10, { year: 2012 }), ...set("D", 1, 12, { year: 2020, height: "22 cm" }), ...set("E", 1, 12, { publisher: "pika", year: 2019 })]))
      .toEqual([["Simple", "Glénat", 25], ["de 2020", "Glénat", 12], ["de 2019", "Pika", 12]]);
    expect(names([...old, ...recent, ...set("F", 1, 8, { height: "22 cm" }).filter((r) => r.number! % 3)])).toHaveLength(2);
  });
  it("reconnaît les noms d'éditeurs de la BnF", () => {
    expect(["pika ed", "dargaud benelux kana", "ed ki oon", "kaze manga", "generation comics panini france", "efsa"].map(publisherName))
      .toEqual(["Pika", "Kana", "Ki-oon", "Crunchyroll Éditions (ex-Kazé)", "Panini Manga", null]);
  });
  it("complète ou forme une série avec des notices isolées", () => {
    const loose = (from: number, to: number) => set("x", from, to).map((r) => ({ ...r, setId: null, publisher: "glenat editions" }));
    expect(discover("Bleach", [...set("A", 1, 15), ...loose(16, 22)])).toMatchObject({ ok: true, count: 22, found: 22 });
    expect(discover("Bleach", [...set("A", 1, 1), ...loose(1, 25)])).toMatchObject({ ok: true, count: 25, found: 25 });
  });
  it("accepte un tome récent noté à un centimètre près, au même prix seulement", () => {
    const next = (over: Partial<BnfRecord>) => discover("Bleach", [...set("A", 1, 20), rec(null, 21, { height: "19 cm", ...over })]);
    expect(next({ price: 7.2 })).toMatchObject({ ok: true, count: 21, found: 21 });
    expect(next({ price: 10.75 })).toMatchObject({ ok: true, count: 20 });
    expect(next({ price: null })).toMatchObject({ ok: true, count: 20 });
    expect(next({ height: "21 cm" })).toMatchObject({ ok: true, count: 20 });
    expect(publisherName("omake manga")).toBe("Omake Books");
  });
  it("lit le titre d'un tome récent, pas celui de sa collection", () => {
    const field = (tag: string, subs: Record<string, string>) => `<datafield tag="${tag}">${Object.entries(subs).map(([c, v]) => `<subfield code="${c}">${v}</subfield>`).join("")}</datafield>`;
    const xml = (fields: string) => `<searchRetrieveResponse><numberOfRecords>1</numberOfRecords><records><record><recordData><record>${fields}</record></recordData></record></records></searchRetrieveResponse>`;
    expect(parseRecords(xml(field("200", { a: "&#136;L'&#137;atelier", h: "14" }) + field("225", { a: "Seinen" }))).records[0]).toMatchObject({ setTitle: "L'atelier", number: 14 });
    expect(parseRecords(xml(field("200", { a: "Le choc" }) + field("225", { a: "Naruto", v: "12" }))).records[0]).toMatchObject({ setTitle: "Naruto", number: 12 });
    const read = (fields: string) => { const [r] = parseRecords(xml(fields)).records; return [r!.setTitle, r!.number]; };
    const collection = field("225", { a: "Shonen Kana" });
    expect(read(field("200", { a: "Hunter X Hunter - Tome 39" }) + collection)).toEqual(["Hunter X Hunter", 39]);
    expect(read(field("200", { a: "One Piece - Édition originale - Tome 113" }) + collection)).toEqual(["One Piece", 113]);
    expect(read(field("200", { a: "A Couple of Cuckoos T11" }) + collection)).toEqual(["A Couple of Cuckoos", 11]);
    // Coffrets, éditions collector et titres qui finissent par un chiffre : pas un tome.
    for (const a of ["One Piece 113", "The Rising of the Shield Hero - vol. 22 - Édition collector", "Ranma 1/2"]) expect(read(field("200", { a }) + collection)[1]).toBeNull();
    // Blue Lock 26 est rangé sous le tome 22; les arcs de Haikyu !! ont leur propre numérotation.
    expect(read(field("200", { a: "Blue lock", h: "26" }) + field("461", { t: "Blue lock", v: "22" }))).toEqual(["Blue lock", null]);
    expect(read(field("200", { a: "Qualifications", h: "3" }) + field("461", { t: "Haikyu !!", v: "7" }))).toEqual(["Haikyu !!", 7]);
  });
  it("survit à une notice vide", () => {
    const { records } = parseRecords("<searchRetrieveResponse><numberOfRecords>1</numberOfRecords><records><record><recordData/></record></records></searchRetrieveResponse>");
    expect(records).toMatchObject([{ isbns: [], number: null }]);
    expect(discover("Bleach", records).ok).toBe(false);
  });
});

describe("éditions choisies à la main", () => {
  const row = { "Série": "Berserk", "Éditeur": "Glénat", "Édition": "", "Tomes": "3" };
  const code = "9782344062814", other = "9782344065662";

  it("arrête tout sur un ISBN mal recopié", () => {
    expect([...parsePicks(`4:${code}`)]).toEqual([[4, code]]);
    expect(() => parsePicks("4:9782344062815")).toThrow(/illisible/);
    expect(() => parsePicks(code)).toThrow(/illisible/);
  });

  it("complète une édition sans perdre ses tomes", () => {
    const had = [{ ...row, Tome: "1", ISBN: other, "Année": "2004" }];
    const lines = buildEdition({ ...row, ISBN: `3:${code}` }, [], [rec("A", 3, { isbns: [code], year: 2026 })], had);
    expect(lines.map((l) => [l.Tome, l.ISBN, l["Année"]])).toEqual([["1", other, "2004"], ["3", code, "2026"]]);
  });

  it("refait l'édition à partir de ses ensembles, le choix manuel l'emporte", () => {
    const lines = buildEdition({ ...row, "Ensembles BnF": "A", ISBN: `2:${code}` }, [rec("A", 1, { isbns: ["a"] }), rec("A", 2, { isbns: ["b"] }), rec("A", 9, { isbns: ["c"] })], [], []);
    expect(lines.map((l) => [l.Tome, l.ISBN])).toEqual([["1", "a"], ["2", code]]);
  });
});
