import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Arrivée par le lien du courriel, quand le modèle avec code n'est pas encore installé dans Supabase. */
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code");
  if (!code) redirect("/connexion?lien=expire");
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  redirect(error ? "/connexion?lien=expire" : "/collection");
}
