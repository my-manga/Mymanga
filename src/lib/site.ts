/** Adresse publique du site. Vercel la fournit : SITE_URL sert à la remplacer par un domaine à soi. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string | null {
  const url = env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  return url ? url.replace(/\/$/, "") : null;
}
