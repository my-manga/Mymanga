import { describe, expect, it } from "vitest";
import { describeExpected, describeQcDate } from "@/lib/dates";
import { toIsbn13 } from "@/lib/isbn";
import { formatRanges, parseRanges } from "@/lib/ranges";
import { searchKey } from "@/lib/text";
import { parseDate, parsePrice, parsePublisher } from "../scripts/import-lib";

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("plages de tomes", () => {
  it("lit les formats courants", () => {
    const ranges = [{ from: 1, to: 49 }, { from: 88, to: 110 }, { from: 112, to: 112 }];
    expect(parseRanges("1 à 49, 88-110 et 112")).toEqual({ ok: true, ranges });
    expect(parseRanges("1–49; 88 — 110\n112")).toEqual({ ok: true, ranges });
    expect(parseRanges("0, 10.5")).toEqual({ ok: true, ranges: [{ from: 0, to: 0 }, { from: 10.5, to: 10.5 }] });
  });
  it.each(["", "abc", "5 à 2", "-3", "1 à"])("refuse « %s »", (s) => expect(parseRanges(s).ok).toBe(false));
  it("résume les trous", () => {
    expect(formatRanges(upTo(114).filter((n) => n >= 50 && n <= 87), upTo(114))).toBe("50 à 87");
    expect(formatRanges([1, 2, 5], upTo(6))).toBe("1, 2, 5");
    expect(formatRanges([10, 11, 12], [10, 10.5, 11, 12])).toBe("10, 11, 12");
    expect(formatRanges([], upTo(3))).toBe("");
  });
});

it("cherche sans accents ni ponctuation", () => {
  expect(searchKey("L'Attaque des Titans é n° 8")).toBe("l attaque des titans e n 8");
  expect(searchKey("%_")).toBe("");
});

it("n'affiche jamais une estimation comme une date sûre", () => {
  expect(describeQcDate("2027-05-23", "estimated")).toBe("vers mai 2027, estimation");
  expect(describeQcDate("2027-05-01", "month")).toBe("mai 2027");
  expect(describeQcDate("2025-11-03", "confirmed")).toBe("3 novembre 2025");
  expect(describeQcDate(null, "unknown")).toBe("Date au Québec inconnue");
  expect(describeExpected("2027-05-31", "2026-12-27")).toBe("entre avril et juin 2027, estimation");
  expect(describeExpected("2028-01-31", "2026-12-27")).toBe("entre décembre 2027 et février 2028, estimation");
  expect(describeExpected("2027-01-10", "2026-12-27")).toBe("d'ici la fin de février 2027, estimation");
  expect(describeExpected("2027-03-10", "2027-02-01")).toBe("d'ici la fin d'avril 2027, estimation");
});

it("lit les valeurs du CSV", () => {
  expect([parsePrice("14.95 $"), parsePrice("14,95 $"), parsePrice("15"), parsePrice("gratuit"), parsePrice("")]).toEqual([1495, 1495, 1500, null, null]);
  expect(parseDate("2024-12")).toEqual({ on: "2024-12-01", precision: "month" });
  expect([parseDate("2024-13"), parseDate("2025-02-30"), parseDate("bientôt")]).toEqual([null, null, null]);
  expect(parsePublisher("Crunchyroll Éditions (ex-Kazé)")).toEqual({ name: "Crunchyroll Éditions", aliases: ["Kazé"] });
});

it("valide et convertit les ISBN", () => {
  expect(toIsbn13("978-2-344-06281-4")).toBe("9782344062814");
  expect(toIsbn13("2-07-036822-X")).toBe("9782070368228"); // ancien ISBN-10
  for (const bad of ["9782344062815", "2070368229", "0123456789012", "", "abc"]) expect(toIsbn13(bad)).toBeNull();
});

describe("sortie en France", () => {
  const p = (published_year: number | null, french_on: string | null = null, french_precision: "day" | "month" | null = french_on ? "day" : null) => ({ published_year, french_on, french_precision });
  it("dit le jour, le mois ou l'année, sans en inventer plus", async () => {
    const { frenchRelease } = await import("../src/lib/dates");
    expect(frenchRelease([p(2018, "2018-10-17")])).toBe("17 octobre 2018");
    expect(frenchRelease([p(2018, "2018-10-01", "month")])).toBe("octobre 2018");
    expect(frenchRelease([p(2018)])).toBe("2018");
    expect(frenchRelease([p(null)])).toBeNull();
    expect(frenchRelease([])).toBeNull();
  });
  it("ne prend pas la date d'une réimpression pour celle de la sortie", async () => {
    const { frenchRelease } = await import("../src/lib/dates");
    expect(frenchRelease([p(2003), p(2020, "2020-06-17")])).toBe("2003");
    expect(frenchRelease([p(2003, "2003-05-07"), p(2020, "2020-06-17")])).toBe("7 mai 2003");
  });
});
