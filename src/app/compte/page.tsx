import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { Header } from "@/components/header";
import { alertsReady } from "@/lib/alerts";
import { Notify } from "@/components/notify";
import { requireUser } from "@/lib/supabase/server";
import { deleteAccount, setAlerts } from "./actions";
import { ImportForm } from "./import-form";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Mon compte" };

export default async function AccountPage() {
  const { supabase, email } = await requireUser();
  const [{ data, error }, key] = await Promise.all([supabase.from("alert_setting").select("enabled").maybeSingle(), supabase.rpc("push_public_key")]);
  if (error ?? key.error) throw error ?? key.error;
  const on = data?.enabled ?? false;
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-xl space-y-10 px-4 pb-16 [&_h2]:text-xl [&_h2]:font-bold">
        <div>
          <PageTitle tomo="compte">
            <h1 className="title">Mon compte</h1>
            <p className="mt-2 break-words text-lg">{email}</p>
          </PageTitle>
        </div>
        {key.data && <section className="space-y-3">
          <h2>Notifications</h2>
          <p>Un message sur cet appareil quand un tome qui te manque sort, paraît en français ou reçoit une date au Québec. Jamais la nuit.</p>
          <Notify publicKey={key.data as string} />
        </section>}
        <section className="space-y-3">
          <h2>Courriels de sortie</h2>
          <p>{on ? "Tu reçois un courriel quand un tome qui te manque sort au Québec." : "Reçois un courriel quand un tome qui te manque sort au Québec. Tu peux arrêter en tout temps."}</p>
          {!alertsReady(process.env) && <p className="text-soft">L&apos;envoi des courriels n&apos;est pas encore en marche. Ton choix sera gardé pour ce moment-là.</p>}
          <form action={setAlerts}>
            <input type="hidden" name="on" value={on ? "0" : "1"} />
            <button className={on ? "button-quiet" : "button"}>{on ? "Arrêter les courriels" : "Activer les courriels"}</button>
          </form>
        </section>
        <section className="space-y-3">
          <h2>L&apos;application</h2>
          <p>Mets MyManga sur ton écran d&apos;accueil, avec son icône et le plein écran.</p>
          <Link className="button-quiet" href="/application">Voir comment l&apos;installer</Link>
        </section>
        <section className="space-y-3">
          <h2>Importer des tomes</h2>
          <p>Un fichier CSV avec les colonnes « Série » et « Tomes possédés », par exemple 1 à 49, 88 à 110. Les tomes déjà dans ta collection y restent.</p>
          <ImportForm />
        </section>
        <section className="space-y-3">
          <h2>Exporter ma collection</h2>
          <p>Tes tomes, tes lectures, tes versions spéciales, tes envies, tes commandes, tes prêts et tes notes. Le fichier s&apos;ouvre dans Excel. Réimporté ici, il redonne tes tomes, et tes lectures si tu coches la case.</p>
          <a className="button-quiet" href="/compte/export" download>Télécharger le CSV</a>
        </section>
        <section className="space-y-3">
          <h2>Se déconnecter</h2>
          <form action={signOut}><button className="button-quiet">Se déconnecter</button></form>
        </section>
        <section className="space-y-3">
          <h2>Supprimer mon compte</h2>
          <p>Ton courriel et toute ta collection seront effacés. C&apos;est définitif : exporte-la d&apos;abord si tu veux la garder.</p>
          <form action={deleteAccount} className="space-y-3">
            <label className="flex min-h-11 items-center gap-3"><input className="size-5 accent-obi" type="checkbox" name="confirm" required />Je veux tout effacer</label>
            <button className="button-quiet">Supprimer mon compte</button>
          </form>
        </section>
        <Link className="inline-flex min-h-11 items-center underline" href="/confidentialite">Confidentialité</Link>
      </main>
    </>
  );
}
