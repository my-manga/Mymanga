import type { createClient } from "./supabase/server";

/** Ce qu'un visiteur voulait faire avant de se connecter, gardé une heure dans un témoin. */
export const AFTER_LOGIN = "apres";

export function parseAfter(value: string | undefined): { path: string; follow: number | null } {
  if (value === "scan") return { path: "/scan", follow: null };
  const m = /^(suivre|tome):([1-9]\d{0,14})$/.exec(value ?? "");
  if (!m) return { path: "/collection", follow: null };
  return m[1] === "suivre" ? { path: `/edition/${m[2]}`, follow: Number(m[2]) } : { path: `/tome/${m[2]}`, follow: null };
}

/** Reprend l'action. Un échec ne bloque jamais la connexion : la page de la série offre encore le bouton. */
export async function resumeAfterLogin(supabase: Awaited<ReturnType<typeof createClient>>, value: string | undefined): Promise<string> {
  const { path, follow } = parseAfter(value);
  if (follow) {
    const { data } = await supabase.auth.getClaims();
    if (data?.claims.sub) {
      const { error } = await supabase.from("follow").upsert({ user_id: data.claims.sub, edition_id: follow }, { onConflict: "user_id,edition_id", ignoreDuplicates: true });
      if (error) console.error("reprise", error.code);
    }
  }
  return path;
}
