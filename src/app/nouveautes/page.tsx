import type { Metadata } from "next";
import Link from "next/link";
import { Cover } from "@/components/cover";
import { FilterBar } from "@/components/filter-bar";
import { Filters } from "@/components/filters";
import { Header } from "@/components/header";
import { loadEditions } from "@/lib/cards";
import { filterRows, readFilter } from "@/lib/filter";
import { describeQcDate, monthOf, todayInQuebec, type QcDateStatus } from "@/lib/dates";
import { viewer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Nouveautés manga en français", description: "Les mangas parus en français depuis six mois, avec les liens pour les acheter dans une librairie du Québec.", alternates: { canonical: "/nouveautes" } };

type NewVolume = { volume_id: number; edition_id: number; title: string; edition_name: string; number: number | null; label: string | null; seen_on: string; local_date: boolean; qc_date_status: QcDateStatus; owned?: boolean; followed?: boolean };
const VIEWS = [["", "Toutes"], ["mes-series", "Mes séries"]] as const;

export default async function NewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, userId } = await viewer();
  const params = await searchParams;
  const view = userId && params.voir === "mes-series" ? "mes-series" : "";
  const query = supabase.from(userId ? "new_volumes" : "new_releases").select("*");
  const [{ data, error }, orders, cards] = await Promise.all([
    (view ? query.eq("followed", true) : query).order("seen_on", { ascending: false }).order("title").order("volume_id").limit(300),
    userId ? supabase.from("book_order").select("volume_id") : { data: [], error: null },
    loadEditions().catch(() => []),
  ]);
  if (error ?? orders.error) throw error ?? orders.error;
  const ordered = new Set(orders.data!.map((o) => o.volume_id));
  const filter = readFilter(params), year = Number(todayInQuebec().slice(0, 4)), ids = new Set((data as NewVolume[]).map((v) => v.edition_id));
  const all = filterRows(data as NewVolume[], cards, filter, year);
  // Une réédition n'est une nouvelle que pour qui la suit : les autres passent à la fin.
  const again = all.filter((v) => v.edition_name !== "Simple" && !v.followed);
  const months = [...Map.groupBy(all.filter((v) => !again.includes(v)), (v) => monthOf(v.seen_on)), ...(again.length ? [["Rééditions et éditions spéciales", again] as const] : [])];

  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-6xl px-4 pb-16">
        <PageTitle tomo="nouveautes">
          <h1 className="title">Nouveautés</h1>
          <p className="mt-1 max-w-2xl text-soft">Les tomes parus en français depuis six mois, selon leur arrivée à la Bibliothèque nationale de France. Une date d&apos;ici s&apos;affiche quand on la connaît.</p>
        </PageTitle>
        {userId && <Filters label="Filtrer les nouveautés" path="/nouveautes" views={VIEWS} current={view} filter={filter} />}
        <FilterBar path="/nouveautes" cards={cards.filter((c) => ids.has(c.id))} filter={filter} year={year} count={all.length} kept={view ? { voir: view } : {}} />
        {months.length === 0 && <p className="mt-6">{Object.keys(filter).length ? "Aucune nouveauté avec ces filtres." : view ? "Rien de nouveau dans tes séries depuis six mois." : "Aucune nouveauté pour l'instant."}</p>}
        {months.map(([month, volumes], m) => (
          <section key={month} className="mt-8">
            <h2 className="subtitle">{month}</h2>
            <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 md:grid-cols-5 lg:grid-cols-7">
              {volumes.map((v, i) => (
                <li key={v.volume_id}>
                  <Link className="group block" href={`/tome/${v.volume_id}`}>
                    <Cover volume={v.volume_id} title={v.title} number={v.number} eager={m === 0 && i < 9} />
                    <h3 className="mt-2 text-[15px] font-bold leading-snug group-hover:underline">{v.title}</h3>
                    <p className="text-sm text-soft">{v.label ?? `Tome ${v.number}`}{v.edition_name !== "Simple" && `, édition ${v.edition_name}`}</p>
                  </Link>
                  {v.local_date && <p className="text-sm">Ici : {describeQcDate(v.seen_on, v.qc_date_status)}</p>}
                  {v.owned ? <p className="text-sm font-bold text-next">Tu l&apos;as</p> : ordered.has(v.volume_id) ? <p className="text-sm font-bold text-next">Commandé</p> : v.followed && <p className="text-sm font-bold text-obi">Il te manque</p>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
