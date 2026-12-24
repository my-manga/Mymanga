import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { Offer } from "@/components/offer";
import { describeQcDate, type QcDateStatus } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sorties" };

type Release = { volume_id: number; title: string; edition_name: string; number: number | null; label: string | null; qc_date: string; qc_date_status: QcDateStatus; upcoming: boolean; price_cents: number | null; url: string | null; retailer: string | null };

function List({ items, empty }: { items: Release[]; empty: string }) {
  if (!items.length) return <p className="mt-2">{empty}</p>;
  return (
    <ul className="mt-3 divide-y-2 divide-ink/15">
      {items.map((r) => (
        <li key={r.volume_id} className="flex gap-4 py-4">
          <span aria-hidden className={`spine w-3 shrink-0 ${r.upcoming ? "spine-next" : "spine-missing"}`} />
          <div>
            <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${r.volume_id}`}>{r.title}, {r.label ?? `tome ${r.number}`}</Link></h3>
            {r.edition_name !== "Simple" && <p className="text-soft">Édition {r.edition_name}</p>}
            <p>{describeQcDate(r.qc_date, r.qc_date_status)}</p>
            {r.url && r.retailer && <Offer url={r.url} retailer={r.retailer} cents={r.price_cents} />}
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
          <h1 className="font-display text-3xl">Sorties au Québec</h1>
          <p className="mt-2 text-lg">Seulement les tomes que tu n&apos;as pas, dans les séries que tu suis.</p>
        </div>
        <section><h2 className="text-xl font-bold">À venir</h2><List items={all.filter((r) => r.upcoming)} empty="Aucune date connue pour l'instant dans tes séries." /></section>
        <section><h2 className="text-xl font-bold">Sortis depuis trois mois</h2><List items={all.filter((r) => !r.upcoming).reverse()} empty="Rien de récent ne te manque." /></section>
      </main>
    </>
  );
}
