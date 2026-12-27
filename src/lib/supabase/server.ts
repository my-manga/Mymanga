import { createServerClient } from "@supabase/ssr";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseEnv } from "./env";

export async function createClient() {
  const store = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Composant serveur : cookies en lecture seule. proxy.ts rafraîchit la session.
        }
      },
    },
  });
}

/** Pour envoyer le courriel de connexion : son lien s'ouvre dans n'importe quel navigateur, pas seulement celui de la demande. */
export function createLinkClient() {
  const { url, key } = supabaseEnv();
  return createPlainClient(url, key, { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** Pour les pages publiques : userId est null chez un visiteur. */
export async function viewer() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims.sub ?? null };
}

/** À appeler dans chaque page et action privée : proxy.ts ne sert pas de barrière de sécurité. */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) redirect("/connexion");
  return { supabase, userId: data.claims.sub, email: data.claims.email ?? "" };
}
