import { nameKey } from "./authors";
import { statusLabel } from "./series";
import { searchKey, slugify } from "./text";

/** Ce qu'il faut d'une édition pour la chercher et l'afficher dans une liste. */
export type EditionCard = {
  id: number; name: string; status: string; publisher: string; series_id: number; title: string; keys: string;
  audience: string | null; genres: string[]; origin: string | null; ended: number | null; last_year: number | null;
  volumes: number; covers: number[]; authors: string[];
};

export const FIELDS = ["q", "lettre", "type", "genre", "auteur", "editeur", "statut", "taille", "origine"] as const;
export type Field = (typeof FIELDS)[number];
export type Filter = Partial<Record<Field, string>>;
export type Option = { value: string; name: string; count: number };
export type Facets = { letters: string[]; authors: string[]; selects: { field: Field; label: string; all: string; options: Option[] }[] };
type Params = Record<string, string | string[] | undefined>;

export const readFilter = (params: Params): Filter =>
  Object.fromEntries(FIELDS.flatMap((f) => { const v = params[f]; const text = typeof v === "string" ? v.trim().slice(0, 80) : ""; return text ? [[f, text]] : []; }));

/** Adresse d'une page avec ses filtres; « extra » remplace ou retire. */
export function hrefOf(path: string, filter: Filter, extra: Record<string, string | number | undefined> = {}) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...filter, ...extra })) if (v !== undefined && v !== "") query.set(k, String(v));
  return query.size ? `${path}?${query}` : path;
}

export const letterOf = (title: string) => { const first = searchKey(title)[0] ?? "0"; return /[a-z]/.test(first) ? first : "0"; };
const SIZES: Record<string, [string, (n: number) => boolean]> = {
  courte: ["Courte, 5 tomes ou moins", (n) => n <= 5], moyenne: ["Moyenne, 6 à 15 tomes", (n) => n > 5 && n <= 15], longue: ["Longue, 16 tomes et plus", (n) => n > 15],
};
const STATES: Record<string, string> = { "en-cours": "En cours", terminee: "Terminée", arretee: "En pause ou arrêtée" };
const stateOf = (c: EditionCard, year: number) => {
  const label = statusLabel(c.status, c.last_year, c.ended, year, c.volumes);
  return label === "En cours" ? "en-cours" : /^Termin|^Un seul/.test(label) ? "terminee" : "arretee";
};
const sizeOf = (c: EditionCard) => Object.keys(SIZES).find((k) => SIZES[k]![1](c.volumes))!;

const words = (text: string) => searchKey(text).split(" ").filter(Boolean).slice(0, 8);
/** Chaque mot doit être présent, pas forcément à la suite : « kaiju 8 » trouve « Kaiju n° 8 ». */
const has = (key: string, text: string) => words(text).every((w) => key.includes(w));

export function matches(c: EditionCard, f: Filter, year: number): boolean {
  return (!f.q || has(c.keys, f.q) || c.authors.some((a) => has(searchKey(a), f.q!)))
    && (!f.lettre || letterOf(c.title) === f.lettre)
    && (!f.type || slugify(c.audience ?? "") === f.type)
    && (!f.genre || c.genres.some((g) => slugify(g) === f.genre))
    && (!f.auteur || c.authors.some((a) => has(nameKey(a), f.auteur!)))
    && (!f.editeur || slugify(c.publisher) === f.editeur)
    && (!f.statut || stateOf(c, year) === f.statut)
    && (!f.taille || sizeOf(c) === f.taille)
    && (!f.origine || slugify(c.origin ?? "Japon") === f.origine);
}

/** Les lignes d'une page dont la série passe les filtres. Une édition trop neuve pour être connue reste visible sans filtre. */
export function filterRows<T extends { edition_id: number }>(rows: T[], cards: EditionCard[], f: Filter, year: number): T[] {
  if (!Object.keys(f).length) return rows;
  const ok = new Set(cards.filter((c) => matches(c, f, year)).map((c) => c.id));
  return rows.filter((r) => ok.has(r.edition_id));
}

/**
 * Les choix offerts, comptés avec les autres filtres déjà mis : aucun choix ne mène à une liste vide.
 * Le choix en cours reste toujours offert, sinon on ne pourrait plus le voir.
 */
export function facetsOf(cards: EditionCard[], f: Filter, year: number): Facets {
  const without = (field: Field) => cards.filter((c) => matches(c, { ...f, [field]: undefined }, year));
  const options = (field: Field, of: (c: EditionCard) => [string, string][], order?: string[]): Option[] => {
    const all = new Map<string, Option>();
    for (const c of without(field)) for (const [value, name] of of(c)) { const o = all.get(value); if (o) o.count++; else all.set(value, { value, name, count: 1 }); }
    const current = f[field];
    if (current && !all.has(current)) { const name = cards.flatMap(of).find(([v]) => v === current)?.[1]; if (name) all.set(current, { value: current, name, count: 0 }); }
    return [...all.values()].sort((a, b) => (order ? order.indexOf(a.value) - order.indexOf(b.value) : a.name.localeCompare(b.name, "fr")));
  };
  const named = (name: string | null): [string, string][] => (name ? [[slugify(name), name]] : []);
  const selects: Facets["selects"] = [
    { field: "type", label: "Type", all: "Tous", options: options("type", (c) => named(c.audience)) },
    { field: "genre", label: "Genre", all: "Tous", options: options("genre", (c) => c.genres.flatMap(named)) },
    { field: "editeur", label: "Maison d'édition", all: "Toutes", options: options("editeur", (c) => named(c.publisher)) },
    { field: "statut", label: "Parution en français", all: "Peu importe", options: options("statut", (c) => { const s = stateOf(c, year); return [[s, STATES[s]!]]; }, Object.keys(STATES)) },
    { field: "taille", label: "Longueur", all: "Peu importe", options: options("taille", (c) => { const s = sizeOf(c); return [[s, SIZES[s]![0]]]; }, Object.keys(SIZES)) },
    { field: "origine", label: "Origine", all: "Tous", options: options("origine", (c) => named(c.origin ?? "Japon")) },
  ];
  const authors = new Map(without("auteur").flatMap((c) => c.authors.map((a) => [nameKey(a), a] as const)));
  return {
    letters: [...new Set(without("lettre").map((c) => letterOf(c.title)))].sort(),
    authors: [...authors.values()].sort((a, b) => a.localeCompare(b, "fr")),
    selects: selects.filter((s) => s.options.length > 1 || f[s.field]),
  };
}

/** Le nom lisible de chaque filtre en cours, pour le retirer d'un toucher. */
export function activeOf(f: Filter, facets: Facets): { field: Field; name: string }[] {
  return FIELDS.filter((k) => f[k]).map((field) => ({
    field,
    name: field === "q" ? `« ${f.q} »` : field === "lettre" ? (f.lettre === "0" ? "Chiffres" : `Lettre ${f.lettre!.toUpperCase()}`)
      : facets.selects.find((s) => s.field === field)?.options.find((o) => o.value === f[field])?.name ?? f[field]!,
  }));
}
