import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { unsubscribe } from "@/lib/unsubscribe";
import { Logo } from "@/components/logo";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Arrêter les alertes", robots: { index: false } };

async function stop(form: FormData) {
  "use server";
  redirect((await unsubscribe(form.get("jeton"))) ? "/desabonnement?fait=1" : "/desabonnement");
}

/** Un bouton plutôt qu'un effet à l'ouverture : les antivirus ouvrent les liens des courriels. */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { jeton, fait } = await searchParams;
  return (
    <main id="contenu" className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <Logo />
      <PageTitle tomo="desabonnement"><h1 className="title leading-tight">{fait ? "Les alertes sont arrêtées" : "Arrêter les alertes"}</h1></PageTitle>
      {fait ? <p>Tu peux les réactiver en tout temps dans ton compte.</p>
        : typeof jeton === "string" ? (
          <form action={stop} className="space-y-4">
            <p>Tu ne recevras plus de courriel quand un tome sort. Ta collection ne change pas.</p>
            <input type="hidden" name="jeton" value={jeton} />
            <button className="button">Arrêter les alertes</button>
          </form>
        ) : <p>Ce lien est incomplet. Tu peux arrêter les alertes dans <Link className="underline" href="/compte">ton compte</Link>.</p>}
    </main>
  );
}
