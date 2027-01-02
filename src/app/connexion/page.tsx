import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ForgetOffline } from "@/components/offline";
import { Cover } from "@/components/cover";
import { AFTER_LOGIN, parseAfter } from "@/lib/after-login";
import { createClient } from "@/lib/supabase/server";
import { LinkSession } from "./link-session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ lien?: string | string[] }> }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data) redirect("/collection");
  const after = (await cookies()).get(AFTER_LOGIN)?.value;
  return (
    <main id="contenu" className="mx-auto flex min-h-[80dvh] max-w-xl flex-col justify-center gap-8 px-4 py-10">
      <p className="font-display text-2xl font-extrabold tracking-tight">My<span className="ml-px rounded-sm bg-next px-1 text-paper">Manga</span></p>
      <div aria-hidden className="grid grid-cols-5 gap-2 sm:gap-3">
        {["Samouraï", "Volley", "Pirates", "Sorcières", "Détective"].map((t, i) => <Cover key={t} className={i === 3 ? "ghost" : ""} title={t} number={i + 1} />)}
      </div>
      <div>
        <h1 className="title leading-tight">Vois d&apos;un coup d&apos;œil les tomes qui te manquent</h1>
        <p className="mt-3 text-lg">Entre ton courriel. On t&apos;envoie un courriel de connexion, sans mot de passe à retenir.</p>
        {after && <p className="mt-3 font-bold">{parseAfter(after).follow ? "La série que tu as choisie sera suivie dès que tu seras connecté." : after === "scan" ? "Le scanneur s'ouvrira dès que tu seras connecté." : "Tu reviendras à ton tome dès que tu seras connecté."}</p>}
      </div>
      <LinkSession expired={(await searchParams).lien === "expire"} />
      <ForgetOffline />
      <LoginForm />
      <Link className="button-quiet" href="/catalogue">Parcourir le catalogue sans compte</Link>
    </main>
  );
}
