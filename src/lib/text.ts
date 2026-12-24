/** Texte sans accents ni ponctuation, pour chercher « atelier » ou « kaiju 8 ». */
export const searchKey = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const slugify = (s: string) => searchKey(s).replace(/ /g, "-");
