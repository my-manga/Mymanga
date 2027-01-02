import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { PopularRows } from "@/components/popular";
import { loadCards, loadPopularity } from "@/lib/cards";
import { popular } from "@/lib/popular";
import { viewer } from "@/lib/supabase/server";
import { LinkSession } from "./connexion/link-session";

export const metadata: Metadata = { title: { absolute: "MyManga : ta collection de mangas en français, au Québec" }, alternates: { canonical: "/" } };

type Fresh = { volume_id: number; title: string; number: number | null; label: string | null };

export default async function Home({ searchParams }: { searchParams: Promise<{ code?: string | string[]; error?: string | string[] }> }) {
  const { code, error } = await searchParams;
  // Supabase renvoie ici si l'adresse de retour n'est pas dans sa liste permise.
  if (typeof code === "string") redirect(`/auth/callback?code=${encodeURIComponent(code)}`);
  if (error) redirect("/connexion?lien=expire");
  const { supabase, userId } = await viewer();
  if (userId) redirect("/collection");
  const [fresh, cards, views] = await Promise.all([
    supabase.from("new_releases").select("volume_id, title, number, label").order("seen_on", { ascending: false }).order("volume_id").limit(12),
    loadCards(), loadPopularity().catch(() => []), // l'accueil s'ouvre même sans classement
  ]);
  if (fresh.error) throw fresh.error;
  const best = popular(cards, views, 3);

  return (
    <>
      <Header guest />
      <main id="contenu" className="mx-auto max-w-6xl space-y-14 px-4 pb-16 pt-6 sm:pt-14">
        <div className="max-w-2xl">
          {/* Supabase renvoie aussi le lien du courriel ici, avec la session après le « # ». */}
          <LinkSession expired={false} />
          <h1 className="font-display text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl">Vois d&apos;un coup d&apos;œil les tomes qui te manquent</h1>
          <p className="mt-5 text-lg">Scanne ta bibliothèque, suis tes séries en français et achète le bon tome dans une librairie d&apos;ici. C&apos;est gratuit.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link className="button" href="/connexion">Commencer ma collection</Link>
            <Link className="button-quiet" href="/catalogue">Parcourir le catalogue</Link>
          </div>
        </div>
        {fresh.data.length > 0 && (
          <section>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="subtitle">Les dernières nouveautés</h2>
              <Link className="inline-flex min-h-11 items-center font-bold text-next underline-offset-4 hover:underline" href="/nouveautes">Tout voir</Link>
            </div>
            <ul className="rail">
              {(fresh.data as Fresh[]).map((v) => (
                <li key={v.volume_id} className="w-32 shrink-0 snap-start sm:w-40">
                  <Link className="group block" href={`/tome/${v.volume_id}`}>
                    <Cover volume={v.volume_id} title={v.title} number={v.number} eager />
                    <span className="mt-2 block truncate font-bold group-hover:underline">{v.title}</span>
                    <span className="block text-sm text-soft">{v.label ?? `Tome ${v.number}`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {best && <PopularRows best={best} more />}
      </main>
    </>
  );
}
