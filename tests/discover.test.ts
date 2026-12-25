import { describe, expect, it } from "vitest";
import { parseRecords, type BnfRecord } from "../scripts/bnf-lib";
import { discover, publisherName } from "../scripts/discover-lib";

let n = 0;
const rec = (setId: string | null, number: number, over: Partial<BnfRecord> = {}): BnfRecord => ({
  setId, setTitle: "Bleach", number, isbns: [`isbn${n++}`], publisher: "glenat", price: 7, height: "18 cm", year: 2010, french: true, ...over });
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
  it("reconnaît les noms d'éditeurs de la BnF", () => {
    expect(["pika ed", "dargaud benelux kana", "ed ki oon", "kaze manga", "generation comics panini france", "efsa"].map(publisherName))
      .toEqual(["Pika", "Kana", "Ki-oon", "Crunchyroll Éditions (ex-Kazé)", "Panini Manga", null]);
  });
  it("survit à une notice vide", () => {
    const { records } = parseRecords("<searchRetrieveResponse><numberOfRecords>1</numberOfRecords><records><record><recordData/></record></records></searchRetrieveResponse>");
    expect(records).toMatchObject([{ isbns: [], number: null }]);
    expect(discover("Bleach", records).ok).toBe(false);
  });
});
