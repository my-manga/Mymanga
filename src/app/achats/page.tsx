import type { Metadata } from "next";
import Link from "next/link";
import { Buy, BuyByTitle, Disclosure } from "@/components/buy";
import { Cover } from "@/components/cover";
import { FilterBar } from "@/components/filter-bar";
import { formatPrice } from "@/components/offer";
import { Header } from "@/components/header";
import { OrderButton } from "@/components/order";
import { loadEditions } from "@/lib/cards";
import { todayInQuebec } from "@/lib/dates";
import { filterRows, readFilter } from "@/lib/filter";
import { requireUser } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "À acheter" };

type Want = { edition_id: number; title: string; edition_name: string; volume_id: number; number: number | null; label: string | null; isbn13: string | null; missing: number; price_cents: number | null; price_from: string | null };

export default async function ShoppingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase } = await requireUser();
  // Les séries commencées d'abord, puis les plus faciles à compléter.
  const [{ data, error }, cards, params] = await Promise.all([
    supabase.from("my_wants").select("*").order("started", { ascending: false }).order("missing").order("title").order("edition_id"),
    loadEditions().catch(() => []), searchParams,
  ]);
  if (error) throw error;
  const all = data as Want[], ids = new Set(all.map((r) => r.edition_id));
  const filter = readFilter(params), year = Number(todayInQuebec().slice(0, 4));
  const list = filterRows(all, cards, filter, year);
  const priced = list.filter((r) => r.price_cents);
  const total = priced.reduce((sum, r) => sum + r.price_cents!, 0);
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        <div>
          <PageTitle tomo="achats">
            <h1 className="title">À acheter</h1>
            <p className="mt-2 text-lg">{all.length ? "Le prochain tome qui te manque dans chaque série. Les plus proches d'être complètes sont en haut." : "Il ne te manque aucun tome paru dans les séries que tu suis."}</p>
          </PageTitle>
          {priced.length > 1 && <p className="mt-2">{priced.length === list.length ? `Ces ${list.length} tomes` : `Les ${priced.length} tomes dont on a le prix`} coûtent <strong>{formatPrice(total)}</strong> avant taxes.</p>}
          {list.length > 0 && <Disclosure />}
          <FilterBar path="/achats" cards={cards.filter((c) => ids.has(c.id))} filter={filter} year={year} count={list.length} />
          {all.length > 0 && list.length === 0 && <p className="mt-5">Aucun tome à acheter avec ces filtres.</p>}
        </div>
        <ul className="rows">
          {list.map((r) => (
            <li key={r.edition_id} className="row">
              <Cover volume={r.volume_id} title={r.title} number={r.number} />
              <div className="min-w-0">
              <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${r.volume_id}`}>{r.title}, {r.label ?? `tome ${r.number}`}</Link></h2>
              {r.edition_name !== "Simple" && <p className="text-soft">Édition {r.edition_name}</p>}
              <p>{r.missing === 1 ? "C'est le dernier qui te manque" : `Il t'en manque ${r.missing}`}</p>
              {r.isbn13 ? <Buy isbn={r.isbn13} cents={r.price_cents} from={r.price_from} /> : <BuyByTitle name={`${r.title} ${r.label ?? `tome ${r.number}`}`} />}
              <div className="mt-2"><OrderButton volume={r.volume_id} edition={r.edition_id} label={`${r.title}, ${r.label ?? `tome ${r.number}`}`} /></div>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
