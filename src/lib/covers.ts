import data from "./covers.json";

/** « editeur » : image choisie à la main. « bnf » : image de la BnF, à citer avec sa date de récupération. */
type Batch = { source: string; date: string; files: Record<string, string> };
/** Clé : le tome, ou « v » et la version. Valeur : le nom du fichier, vide si aucune source n'a d'image. */
const FILES = new Map((data as unknown as Batch[]).flatMap(({ source, date, files }) => Object.entries(files).map(([key, name]) => [key, { source, date, name }] as const)));

export type Volume = number | null | (number | undefined)[];
const keysOf = (volume: Volume | undefined, version?: number | null) =>
  [version && `v${version}`, ...(Array.isArray(volume) ? volume : [volume]).filter((v) => v != null).slice(0, 3).map(String)].filter((k): k is string => !!k);

/** Le fichier d'une couverture hébergée. Son nom change avec l'image : les navigateurs le gardent un an. */
export function hostedCover(key: string, large: boolean): string | null {
  const file = FILES.get(key);
  return file?.name ? `/couvertures/${large ? "g" : "p"}/${file.name}.${large && file.source === "editeur" ? "webp" : "avif"}` : null;
}

/**
 * Adresse de la couverture : la version d'abord, puis le premier tome qui a une image.
 * Un tome absent de la liste (nouveau, ou illustré par une source qu'on ne copie pas) passe par /couverture, qui cherche l'image sur demande.
 */
export function coverPath(volume: Volume | undefined, version: number | null | undefined, large: boolean): string | null {
  const keys = keysOf(volume, version);
  for (const [i, key] of keys.entries()) {
    const file = hostedCover(key, large);
    if (file) return file;
    if (!FILES.has(key)) return `/couverture/${large ? "grande" : "petite"}/${keys.slice(i).join("-")}?v=16`;
  }
  return null;
}

export const coverOrigin = (volume: number, version?: number | null) => {
  const file = [version && FILES.get(`v${version}`), FILES.get(String(volume))].find((f) => f && f.name);
  return file ? { source: file.source, date: file.date } : null;
};
