import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Disclosure } from "@/components/buy";
import { Header } from "@/components/header";
import { countWishes, WishList, type Wish } from "@/components/wishes";
import { wishesOf } from "@/lib/series";
import { viewer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

type Props = { params: Promise<{ jeton: string }> };

const load = cache(async (token: string) => {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) notFound();
  const { supabase, userId } = await viewer();
  const { data, error } = await supabase.rpc("shared_wishes", { link: token });
  if (error) throw error;
  if (!data) notFound();
  const { name, wishes } = data as { name: string | null; wishes: Wish[] };
  return { title: name ? wishesOf(name) : "Une liste d'envies", wishes, userId };
});

/** Lien privé : visible pour qui le reçoit, jamais dans un moteur de recherche. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { title } = await load((await params).jeton);
  const description = "Des mangas à offrir, avec les liens pour les acheter au Québec.";
  return { title, description, robots: { index: false, follow: false }, referrer: "strict-origin-when-cross-origin", openGraph: { title, description } };
}

export default async function GiftPage({ params }: Props) {
  const { title, wishes, userId } = await load((await params).jeton);
  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        <div>
          <PageTitle tomo="cadeaux">
            <h1 className="title">{title}</h1>
            <p className="mt-2 text-lg">{wishes.length === 0 ? "La liste est vide pour l'instant. Repasse plus tard." : `${countWishes(wishes)}, à offrir en français. Prends bien le numéro de tome indiqué.`}</p>
          </PageTitle>
          {wishes.length > 0 && <Disclosure />}
        </div>
        <WishList list={wishes} readOnly />
      </main>
    </>
  );
}
