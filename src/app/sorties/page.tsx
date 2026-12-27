import type { Metadata } from "next";
import Link from "next/link";
import { Buy, Disclosure } from "@/components/buy";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { describeQcDate, type QcDateStatus } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sorties" };

type Release = { volume_id: number; title: string; edition_name: string; number: number | null; label: string | null; qc_date: string; qc_date_status: QcDateStatus; upcoming: boolean; isbn13: string | null };

function List({ items, empty }: { items: Release[]; empty: string }) {
  if (!items.length) return <p className="mt-2">{empty}</p>;
  return (
    <ul className="rows">
      {items.map((r) => (
        <li key={r.volume_id} className="row">
          <Cover volume={r.volume_id} title={r.title} number={r.number} />
          <div className="min-w-0">
            <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${r.volume_id}`}>{r.title}, {r.label ?? `tome ${r.number}`}</Link></h3>
            {r.edition_name !== "Simple" && <p className="text-soft">Édition {r.edition_name}</p>}
            <p>{describeQcDate(r.qc_date, r.qc_date_status)}</p>
            {r.isbn13 && <Buy isbn={r.isbn13} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function ReleasesPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("my_releases").select("*").order("qc_date").order("title").limit(500);
  if (error) throw error;
  const all = data as Release[];
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl space-y-10 px-4 pb-16">
        <div>
          <h1 className="title">Sorties au Québec</h1>
          <p className="mt-2 text-lg">Seulement les tomes que tu n&apos;as pas, dans les séries que tu suis.</p>
          {all.some((r) => r.isbn13) && <Disclosure />}
        </div>
        <section><h2 className="subtitle">À venir</h2><List items={all.filter((r) => r.upcoming)} empty="Aucune date connue pour l'instant dans tes séries." /></section>
        <section><h2 className="subtitle">Sortis depuis trois mois</h2><List items={all.filter((r) => !r.upcoming).reverse()} empty="Rien de récent ne te manque." /></section>
      </main>
    </>
  );
}
