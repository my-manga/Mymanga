import { describe, expect, it } from "vitest";
import { chaptersAhead, chaptersOf, koboPrefix, koboUrl } from "../src/lib/chapters";

describe("chapitres", () => {
  it("range chaque chapitre dans un seul tome, sans trou", () => {
    const all = Array.from({ length: 16 }, (_, i) => chaptersOf("One Piece", "Simple", 101 + i)!.numbers).flat();
    expect(all).toEqual(Array.from({ length: 1190 - 1016 + 1 }, (_, i) => 1016 + i));
  });

  it("annonce les futurs tomes, puis les chapitres sans tome", () => {
    const ahead = chaptersAhead("One Piece", "Simple", 114);
    expect(ahead.map((c) => [c.tome, c.numbers[0], c.numbers.at(-1)])).toEqual([[115, 1167, 1179], [116, 1180, 1190], [null, 1191, 1196]]);
    // Le tome 115 entre au catalogue : ses chapitres quittent la liste.
    expect(chaptersAhead("One Piece", "Simple", 115)[0]!.tome).toBe(116);
  });

  it("ne dit rien quand on ne sait pas", () => {
    expect(chaptersOf("One Piece", "Simple", 50)).toBeNull();
    expect(chaptersOf("One Piece", "Simple", null)).toBeNull();
    expect(chaptersOf("One Piece", "Couleur", 110)).toBeNull();
    expect(chaptersAhead("Naruto", "Simple", 72)).toEqual([]);
  });

  it("bâtit le lien Kobo, avec ou sans affiliation", () => {
    const plain = "https://www.kobo.com/ca/fr/search?query=One%20Piece%20Chapitre%201192";
    const prefix = "https://click.linksynergy.com/deeplink?id=abc&mid=1&murl=";
    expect(koboUrl("One Piece Chapitre 1192", null)).toBe(plain);
    expect(koboUrl("One Piece Chapitre 1192", prefix)).toBe(prefix + encodeURIComponent(plain));
    expect(koboPrefix({})).toBeNull();
    expect(koboPrefix({ KOBO_AFFILIATE_LINK: prefix })).toBe(prefix);
    expect(() => koboPrefix({ KOBO_AFFILIATE_LINK: "https://ailleurs.example/?murl=" })).toThrow();
  });
});
