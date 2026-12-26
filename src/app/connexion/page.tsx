import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ForgetOffline } from "@/components/offline";
import { Shelf } from "@/components/shelf";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

const numbers = Array.from({ length: 72 }, (_, i) => i + 1);
const owned = numbers.filter((n) => n < 38 || (n > 43 && n < 61) || n > 62);

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ lien?: string | string[] }> }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data) redirect("/collection");
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-8 px-4 py-10">
      <p className="font-display text-xl">MyManga</p>
      <Shelf numbers={numbers} owned={owned} />
      <div>
        <h1 className="font-display text-3xl leading-tight sm:text-4xl">Vois d&apos;un coup d&apos;œil les tomes qui te manquent</h1>
        <p className="mt-3 text-lg">Entre ton courriel. On t&apos;envoie un code, sans mot de passe à retenir.</p>
      </div>
      {(await searchParams).lien === "expire" && <p role="alert" className="font-bold text-obi">Ce lien ne marche plus, ou il a été ouvert dans un autre navigateur. Demande un nouveau code.</p>}
      <ForgetOffline />
      <LoginForm />
      <Link className="underline" href="/confidentialite">Confidentialité</Link>
    </main>
  );
}
