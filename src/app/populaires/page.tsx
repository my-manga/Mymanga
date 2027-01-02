import type { Metadata } from "next";
import { Header } from "@/components/header";
import { PopularRows } from "@/components/popular";
import { loadCards, loadPopularity } from "@/lib/cards";
import { popular } from "@/lib/popular";
import { viewer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Mangas les plus populaires", description: "Les séries de mangas en français les plus populaires, par type et par genre : shōnen, seinen, shōjo, romance, horreur, sport.", alternates: { canonical: "/populaires" } };

export default async function PopularPage() {
  const [{ userId }, cards, views] = await Promise.all([viewer(), loadCards(), loadPopularity()]);
  const best = popular(cards, views);
  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-6xl space-y-14 px-4 pb-16">
        <PageTitle tomo="populaires">
          <h1 className="title">Populaires</h1>
        </PageTitle>
        {best ? <PopularRows best={best} /> : <p>Le classement n&apos;est pas encore prêt.</p>}
      </main>
    </>
  );
}
