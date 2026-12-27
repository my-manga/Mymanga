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

/** Identifiant de suivi du Club Partenaires Amazon.ca, par exemple « mymanga-20 ». */
export function amazonTag(env: Record<string, string | undefined> = process.env): string | null {
  const tag = env.AMAZON_ASSOCIATE_TAG?.trim();
  if (!tag) return null;
  if (!/^[a-z0-9-]+-\d{2}$/i.test(tag)) throw new Error("AMAZON_ASSOCIATE_TAG doit ressembler à « mymanga-20 ».");
  return tag;
}

/**
 * Recherche par ISBN plutôt qu'une fiche : les ISBN en 979 n'ont pas d'adresse /dp/ prévisible.
 * Jamais dans un courriel : Amazon.ca l'interdit (https://associates.amazon.ca/help/node/topic/GQ5CMSPVXBXSFDFV).
 */
export function amazonUrl(isbn: string, tag = amazonTag()): string {
  return `https://www.amazon.ca/s?k=${isbn}${tag ? `&tag=${tag}` : ""}`;
}

/** Tome sans ISBN connu : la recherche par titre vaut mieux qu'aucun lien. leslibraires.ca ne publie pas de modèle de lien pour ça. */
export function titleSearch(name: string, tag = amazonTag()): Shop {
  return { name: "Amazon.ca", url: `https://www.amazon.ca/s?k=${encodeURIComponent(`${name} manga français`)}&i=stripbooks${tag ? `&tag=${tag}` : ""}` };
}

export type Shop = { name: string; url: string };

/** leslibraires.ca d'abord : c'est la librairie qu'on veut encourager. */
export const shops = (isbn: string): Shop[] => [
  { name: "leslibraires.ca", url: buyUrl(isbn) },
  { name: "Amazon.ca", url: amazonUrl(isbn) },
];

/** Formule exigée par Amazon. */
export const AMAZON_DISCLOSURE = "En tant que Partenaire Amazon, je réalise un bénéfice sur les achats remplissant les conditions requises.";

export const DISCLOSURE = "Lien affilié : si tu achètes, MyManga reçoit une petite redevance, sans frais pour toi.";
