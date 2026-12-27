import type { Metadata } from "next";
import Link from "next/link";
import { Buy, Disclosure } from "@/components/buy";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { describeQcDate, todayInQuebec, type QcDateStatus } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import { NextForm } from "./next-form";

export const metadata: Metadata = { title: "À venir" };

type Coming = { volume_id: number; title: string; edition_name: string; number: number | null; label: string | null; qc_date: string; qc_date_status: QcDateStatus; isbn13: string | null; owned: boolean; followed: boolean };
type Next = { edition_id: number; title: string; edition_name: string; last_volume: number; number: number; expected_on: string | null };

function Dated({ items }: { items: Coming[] }) {
  return (
    <ul className="rows">
      {items.map((v) => (
        <li key={v.volume_id} className="row">
          <Cover volume={v.volume_id} title={v.title} number={v.number} />
          <div className="min-w-0">
            <p className="font-bold text-next">{describeQcDate(v.qc_date, v.qc_date_status)}</p>
            <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${v.volume_id}`}>{v.title}, {v.label ?? `tome ${v.number}`}</Link></h3>
            {v.edition_name !== "Simple" && <p className="text-soft">Édition {v.edition_name}</p>}
            {v.isbn13 && !v.owned && <Buy isbn={v.isbn13} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function ComingPage() {
  const { supabase } = await requireUser();
  const [coming, next] = await Promise.all([
    supabase.from("coming_volumes").select("*").order("qc_date").order("title").order("volume_id").limit(300),
    supabase.from("my_next").select("*").order("expected_on", { nullsFirst: false }).order("title").order("edition_id").limit(200),
  ]);
  const error = coming.error ?? next.error;
  if (error) throw error;
  const all = coming.data as Coming[];
  const mine = all.filter((v) => v.followed);
  const others = all.filter((v) => !v.followed);
  const waiting = next.data as Next[];
  const today = todayInQuebec();

  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-10 px-4 pb-16">
        <div>
          <h1 className="title">À venir au Québec</h1>
          <p className="mt-1 text-soft">Les dates affichées en librairie sont les plus sûres. Quand tu en vois une, note-la ici. Si deux personnes notent la même, tout le monde la voit.</p>
          <a className="button mt-4" href="https://www.leslibraires.ca/a-paraitre/" target="_blank" rel="noopener">Voir les dates sur leslibraires.ca</a>
          {all.some((v) => v.isbn13) && <Disclosure />}
        </div>
        <section>
          <h2 className="subtitle">Dans tes séries</h2>
          {mine.length > 0 ? <Dated items={mine} /> : <p className="mt-2">Aucune date notée pour l&apos;instant.</p>}
        </section>
        {waiting.length > 0 && (
          <section>
            <h2 className="subtitle">Prochains tomes sans date</h2>
            <p className="mt-1 text-soft">Le mois est une estimation d&apos;après le rythme des derniers tomes. Une série peut aussi se terminer ou faire une pause.</p>
            <ul className="rows">
              {waiting.map((n) => (
                <li key={n.edition_id} className="row">
                  <Cover className="ghost" volume={n.last_volume} title={n.title} number={n.number} />
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/edition/${n.edition_id}`}>{n.title}, tome {n.number}</Link></h3>
                    {n.edition_name !== "Simple" && <p className="text-soft">Édition {n.edition_name}</p>}
                    <p>{!n.expected_on ? "Date inconnue" : n.expected_on <= today ? "Devrait arriver bientôt, estimation" : describeQcDate(n.expected_on, "estimated")}</p>
                    <NextForm edition={n.edition_id} number={n.number} title={n.title} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {others.length > 0 && <section><h2 className="subtitle">Dans les autres séries</h2><Dated items={others} /></section>}
      </main>
    </>
  );
}
