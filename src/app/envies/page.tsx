import type { Metadata } from "next";
import Link from "next/link";
import { shareWishes, unshareWishes } from "@/app/actions";
import { Disclosure } from "@/components/buy";
import { Header } from "@/components/header";
import { formatPrice } from "@/components/offer";
import { ShareLink } from "@/components/share-link";
import { countWishes, WishList, type Wish } from "@/components/wishes";
import { wishesOf } from "@/lib/series";
import { requireUser } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Mes envies" };

export default async function WishesPage() {
  const { supabase } = await requireUser();
  const [wishes, share] = await Promise.all([
    supabase.from("my_wishes").select("*").order("title").order("edition_id").order("number").order("volume_id").order("variant_id", { nullsFirst: true }),
    supabase.from("wish_share").select("token, name").maybeSingle(),
  ]);
  if (wishes.error ?? share.error) throw wishes.error ?? share.error;
  const list = wishes.data as Wish[];
  const priced = list.filter((w) => w.price_cents);
  const total = priced.reduce((sum, w) => sum + w.price_cents!, 0);
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        <div>
          <PageTitle tomo="envies">
            <h1 className="title">Mes envies</h1>
            {list.length > 0 && <p className="mt-2 text-lg">{countWishes(list)}. Un tome ajouté à ta collection sort de la liste tout seul.</p>}
          </PageTitle>
          {list.length === 0 ? (
            <div className="mt-3 space-y-4">
              <p className="text-lg">Ta liste est vide. Ouvre une série ou un tome, puis touche « Ajouter à mes envies ».</p>
              <Link className="button" href="/catalogue">Ouvrir le catalogue</Link>
            </div>
          ) : (
            <>
              {priced.length > 1 && <p className="mt-2">{priced.length === list.length ? `Ces ${list.length} tomes` : `Les ${priced.length} tomes dont on a le prix`} coûtent <strong>{formatPrice(total)}</strong> avant taxes.</p>}
              <Disclosure />
            </>
          )}
        </div>
        {(share.data || list.length > 0) && (
          <section className="space-y-3 rounded-2xl bg-sheet px-5 py-4">
            <h2 className="font-bold">{share.data ? "Ta liste est partagée" : "Partager ma liste"}</h2>
            {share.data ? (
              <>
                <p>Toute personne qui a ce lien voit tes envies{share.data.name ? ` et le nom « ${share.data.name} »` : ""}, sans avoir de compte. Le reste de ta collection reste privé.</p>
                <ShareLink path={`/cadeaux/${share.data.token}`} title={share.data.name ? wishesOf(share.data.name) : "Ma liste d'envies"} />
                <form action={unshareWishes}><button className="inline-flex min-h-11 cursor-pointer items-center text-soft underline underline-offset-4 hover:text-ink">Arrêter le partage</button></form>
              </>
            ) : (
              <form action={shareWishes} className="space-y-3">
                <p>Crée un lien à envoyer à tes proches pour une fête ou Noël. Ils verront seulement tes envies, sans avoir de compte.</p>
                <label className="block"><span className="mb-1 block">Prénom à afficher, si tu veux</span><input className="field bg-paper" name="name" maxLength={40} autoComplete="off" /></label>
                <button className="button">Créer le lien</button>
              </form>
            )}
          </section>
        )}
        <WishList list={list} />
      </main>
    </>
  );
}
