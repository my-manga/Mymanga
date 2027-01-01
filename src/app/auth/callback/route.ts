import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AFTER_LOGIN, resumeAfterLogin } from "@/lib/after-login";
import { createClient } from "@/lib/supabase/server";

/** Arrivée par le lien du courriel. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  // Sans code, la session est après le « # » : le navigateur le garde en suivant la redirection.
  if (!code) redirect(params.has("error") ? "/connexion?lien=expire" : "/connexion");
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) redirect("/connexion?lien=expire");
  const store = await cookies();
  const after = store.get(AFTER_LOGIN)?.value;
  if (after) store.delete(AFTER_LOGIN);
  redirect(await resumeAfterLogin(supabase, after));
}
