/** Adresse publique du site. Vercel la fournit : SITE_URL sert à la remplacer par un domaine à soi. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string | null {
  const url = env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  return url ? url.replace(/\/$/, "") : null;
}

/** Première adresse du site. Elle continue de marcher : des applications déjà installées s'ouvrent dessus. */
export const FIRST_SITE = "https://mymanga-qc.vercel.app";

/** Où ramener le lien de connexion : à l'adresse d'où il est demandé, si elle est à nous. L'en-tête Host vient du visiteur, on ne le recopie jamais. */
export function loginSite(host: string | null, env?: Record<string, string | undefined>): string | null {
  const site = siteUrl(env);
  return site && host === new URL(FIRST_SITE).host ? FIRST_SITE : site;
}
