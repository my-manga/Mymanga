/** Identifiant reçu de leslibraires.ca après approbation. Sans lui, les liens marchent, mais sans redevance. */
export function affiliateId(env: Record<string, string | undefined> = process.env): string | null {
  const id = env.LESLIBRAIRES_AFFILIATE_ID?.trim();
  if (!id) return null;
  if (!/^\d+$/.test(id)) throw new Error("LESLIBRAIRES_AFFILIATE_ID doit être un nombre.");
  return id;
}

/** Modèle de lien publié sur https://www.leslibraires.ca/affiliation */
export function buyUrl(isbn: string, id = affiliateId()): string {
  return `https://www.leslibraires.ca/ISBN/${isbn}/${id ? `?a=${id}` : ""}`;
}

export const DISCLOSURE = "Lien affilié : si tu achètes, MyManga reçoit une petite redevance, sans frais pour toi.";
