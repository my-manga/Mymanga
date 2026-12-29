/** « short » sert de badge sur la couverture. */
export const KINDS = {
  collector: { name: "Édition collector", short: "Collector" },
  limitee: { name: "Édition limitée", short: "Limitée" },
  jaquette: { name: "Jaquette alternative", short: "Jaquette" },
  autre: { name: "Autre version", short: "Spéciale" },
} as const;
export type Kind = keyof typeof KINDS;
export const isKind = (raw: unknown): raw is Kind => typeof raw === "string" && Object.hasOwn(KINDS, raw);

export const STANDARD = "Édition standard";
export type Version = { id: number; name: string; kind: Kind; isbn13: string | null; contents: string | null; published_year: number | null; list_price_eur: number | null; proposed_by: string | null;
  qc_date?: string | null; qc_precision?: "day" | "month" | null; qc_price_cents?: number | null; qc_from?: string | null; qc_checked_at?: string | null };

/** « Édition collector », « Édition standard et Jaquette alternative » */
export const listNames = (names: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(names);
