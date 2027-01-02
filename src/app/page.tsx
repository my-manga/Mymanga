import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Cover } from "@/components/cover";
import { HomeHeader } from "@/components/home-header";
import { HomeShelf } from "@/components/home-shelf";
import { Icon } from "@/components/icon";
import { TopRow } from "@/components/popular";
import { PopularTabs } from "@/components/popular-tabs";
import { loadCards, loadPopularity } from "@/lib/cards";
import { describeQcDate, type QcDateStatus } from "@/lib/dates";
import { popular, popularTabs } from "@/lib/popular";
import { viewer } from "@/lib/supabase/server";
import { scanFirst } from "./actions";
import { LinkSession } from "./connexion/link-session";

export const metadata: Metadata = { title: { absolute: "MyManga : ta collection de mangas en français, au Québec" }, alternates: { canonical: "/" } };
export const viewport: Viewport = { themeColor: "#10121b", viewportFit: "cover" };

type Fresh = { volume_id: number; title: string; edition_name: string; number: number | null; label: string | null; seen_on: string; local_date: boolean; qc_date_status: QcDateStatus };
type Soon = { volume_id: number; title: string; number: number | null; label: string | null; released_on: string; precision: "day" | "month"; date_from: string };
const nameOf = (v: { number: number | null; label: string | null }) => v.label ?? `Tome ${v.number}`;
/** En bas de ça, le titre « au Québec » promettrait plus que ce qu'on a vérifié. */
const ENOUGH = 6;

export default async function Home({ searchParams }: { searchParams: Promise<{ code?: string | string[]; error?: string | string[] }> }) {
  const { code, error } = await searchParams;
  // Supabase renvoie ici si l'adresse de retour n'est pas dans sa liste permise.
  if (typeof code === "string") redirect(`/auth/callback?code=${encodeURIComponent(code)}`);
  if (error) redirect("/connexion?lien=expire");
  const { supabase, userId } = await viewer();
  if (userId) redirect("/collection");
  const recent = () => supabase.from("new_releases").select("volume_id, title, edition_name, number, label, seen_on, local_date, qc_date_status").order("seen_on", { ascending: false }).order("volume_id").limit(12);
  const [here, all, soon, cards, views] = await Promise.all([
    recent().eq("local_date", true), recent(),
    supabase.from("qc_releases").select("volume_id, title, number, label, released_on, precision, date_from").order("released_on").order("title").order("number").limit(12),
    loadCards(), loadPopularity().catch(() => []), // l'accueil s'ouvre même sans classement
  ]);
  if (here.error ?? all.error ?? soon.error) throw here.error ?? all.error ?? soon.error;
  const local = here.data!.length >= ENOUGH;
  const fresh = (local ? here.data : all.data) as Fresh[];
  // Une édition limitée sort avec le tome : une seule ligne.
  const next = [...new Map((soon.data as Soon[]).map((r) => [r.volume_id, r])).values()].slice(0, 3);
  const best = popular(cards, views, 0);
  const tabs = best ? popularTabs(cards, views) : [];
  const star = best?.top[0];
  const { data: volumes } = star ? await supabase.from("volume").select("id, number").eq("edition_id", star.edition_id).gte("number", 1).lte("number", 5) : { data: null };

  return (
    <div data-plan-c>
      <HomeHeader />
      <main id="contenu" className="mx-auto max-w-6xl space-y-4 px-4 pb-16 sm:space-y-8 sm:pt-4">
        {/* Supabase renvoie aussi le lien du courriel ici, avec la session après le « # ». */}
        <LinkSession expired={false} />
        <div className="grid items-center gap-3 sm:gap-6 lg:grid-cols-[5fr_8fr] lg:gap-10">
          <div>
            <h1 className="font-display text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl lg:text-[3.4rem]">Ta collection.<br />Ton univers.</h1>
            <p className="mt-2 max-w-md text-pretty sm:mt-5 sm:text-xl">Retrouve tes tomes manquants et suis les sorties manga au Québec.</p>
            <div className="mt-3 flex flex-col items-center gap-x-6 gap-y-1 sm:mt-7 sm:flex-row lg:flex-col lg:items-start lg:gap-y-2">
              <Link className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-next px-6 text-lg font-bold text-paper hover:bg-ink sm:w-auto" href="/connexion">Commencer ma collection</Link>
              <Link className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-8 hover:text-next lg:px-1" href="/catalogue">Explorer le catalogue</Link>
            </div>
          </div>
          <HomeShelf sample={star && volumes ? { title: star.title, volumes } : null} />
        </div>

        <div className="flex gap-2 sm:gap-4 sm:rounded-2xl sm:bg-sheet sm:p-3">
          <form action="/catalogue" role="search" className="relative min-w-0 flex-1">
            <button aria-label="Rechercher" className="absolute inset-y-0 left-0 grid w-12 cursor-pointer place-items-center hover:text-next"><Icon name="search" /></button>
            <input type="search" name="q" aria-label="Rechercher un manga ou un auteur" placeholder="Rechercher un manga ou un auteur…" autoComplete="off" enterKeyHint="search" className="min-h-12 w-full text-ellipsis rounded-xl border-2 border-soft bg-paper pl-12 pr-4 text-base placeholder:text-soft sm:min-h-14 sm:text-lg" />
          </form>
          <form action={scanFirst}>
            <button className="inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-3 rounded-xl bg-next font-bold text-paper hover:bg-ink sm:min-h-14 sm:px-7 sm:text-lg"><Icon name="scan" /><span className="max-sm:sr-only">Scanner</span></button>
          </form>
        </div>

        <div className={next.length ? "grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]" : ""}>
          <section className="min-w-0 lg:rounded-2xl lg:border lg:border-line/60 lg:bg-sheet lg:p-5">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="subtitle sm:text-2xl">{local ? "Nouveautés au Québec" : "Nouveautés"}</h2>
              <Link className="more" href="/nouveautes">Tout voir</Link>
            </div>
            <ul className="rail mt-1 lg:mx-0 lg:grid lg:grid-cols-6 lg:overflow-visible lg:px-0 lg:pb-0">
              {fresh.map((v, i) => (
                <li key={v.volume_id} className={`w-32 shrink-0 snap-start sm:w-36 lg:w-auto ${i >= 6 ? "lg:hidden" : ""}`}>
                  <Link className="group flex h-full flex-col overflow-hidden rounded-xl bg-ink text-paper hover:bg-next" href={`/tome/${v.volume_id}`}>
                    <Cover className="rounded-none shadow-none" volume={v.volume_id} title={v.title} number={v.number} eager={i < 6} />
                    <span className="flex flex-1 flex-col p-2 text-sm leading-tight">
                      <span className="line-clamp-2 font-bold">{v.title}</span>
                      <span className="mt-0.5">{nameOf(v)}{v.edition_name !== "Simple" && `, ${v.edition_name}`}</span>
                      {v.local_date && <span className="mt-auto pt-1.5 text-xs">{describeQcDate(v.seen_on, v.qc_date_status)}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {next.length > 0 && (
            <section className="panel flex flex-col p-4 lg:p-5">
              <h2 className="subtitle sm:text-2xl">Prochaines sorties</h2>
              <ul className="mt-3 divide-y divide-line sm:max-lg:grid sm:max-lg:grid-cols-3 sm:max-lg:divide-y-0">
                {next.map((r) => (
                  <li key={r.volume_id}>
                    <Link className="group flex items-center gap-3 py-2.5" href={`/tome/${r.volume_id}`}>
                      <Cover className="w-12 shrink-0" volume={r.volume_id} title={r.title} number={r.number} />
                      <span className="min-w-0 leading-snug">
                        <span className="line-clamp-2 font-bold group-hover:underline">{r.title}</span>
                        <span className="block text-sm">{nameOf(r)}</span>
                        <span className="block text-sm text-soft"><span className="font-bold text-next">{describeQcDate(r.released_on, r.precision === "day" ? "confirmed" : "month")}</span> selon {r.date_from === "Communauté" ? "deux lecteurs" : r.date_from}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link className="mt-auto inline-flex min-h-11 items-center justify-center gap-3 rounded-xl border-2 border-soft px-4 font-bold hover:border-next hover:text-next" href="/a-venir"><Icon name="calendar" className="size-5" />Voir le calendrier</Link>
            </section>
          )}
        </div>

        {best && <div className="space-y-10 pt-4 sm:pt-6"><TopRow best={best} more />{tabs.length > 0 && <PopularTabs rows={tabs} />}</div>}
      </main>
    </div>
  );
}
