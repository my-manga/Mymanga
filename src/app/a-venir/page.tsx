import type { Metadata } from "next";
import Link from "next/link";
import { Buy, Disclosure } from "@/components/buy";
import { Cover } from "@/components/cover";
import { FilterBar } from "@/components/filter-bar";
import { Header } from "@/components/header";
import { OrderButton } from "@/components/order";
import { ShareLink } from "@/components/share-link";
import { loadEditions } from "@/lib/cards";
import { filterRows, readFilter } from "@/lib/filter";
import { describeExpected, describeQcDate, monthOf, todayInQuebec, type QcDateStatus } from "@/lib/dates";
import { viewer } from "@/lib/supabase/server";
import { NextForm } from "./next-form";
import { PageTitle } from "@/components/tomo";

const TITLE = "Sorties manga au Québec, mois par mois";
const DESCRIPTION = "Les prochains mangas en français attendus au Québec : date, prix et liens pour les acheter dans une librairie d'ici.";
export const metadata: Metadata = { title: TITLE, description: DESCRIPTION, alternates: { canonical: "/a-venir" }, openGraph: { siteName: "MyManga", locale: "fr_CA", type: "website", title: TITLE, description: DESCRIPTION, images: { url: "/opengraph-image", width: 1200, height: 630 } } };

type Coming = { volume_id: number; edition_id: number; title: string; edition_name: string; number: number | null; label: string | null; qc_date: string; qc_date_status: QcDateStatus; isbn13: string | null; owned: boolean; followed: boolean };
type Release = { volume_id: number; variant_id: number | null; edition_id: number; title: string; edition_name: string; number: number | null; label: string | null; variant_name: string | null; isbn13: string | null; released_on: string; precision: "day" | "month"; date_from: string; price_cents: number | null; price_from: string | null };
type Next = { edition_id: number; title: string; edition_name: string; last_volume: number; number: number; expected_on: string | null };

/** Commandes en attente, par tome et par version. */
type Ordered = Set<string>;
const keyOf = (volume: number, variant: number | null = null) => `${volume}-${variant ?? ""}`;
const Waiting = () => <p><Link className="inline-flex min-h-11 items-center font-bold underline underline-offset-4" href="/commandes">Commandé</Link></p>;

function Dated({ items, ordered }: { items: Coming[]; ordered: Ordered }) {
  return (
    <ul className="rows">
      {items.map((v) => (
        <li key={v.volume_id} className="row">
          <Cover volume={v.volume_id} title={v.title} number={v.number} />
          <div className="min-w-0">
            <p className="font-bold text-next">{describeQcDate(v.qc_date, v.qc_date_status)}</p>
            <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${v.volume_id}`}>{v.title}, {v.label ?? `tome ${v.number}`}</Link></h3>
            {v.edition_name !== "Simple" && <p className="text-soft">Édition {v.edition_name}</p>}
            {v.owned ? null : ordered.has(keyOf(v.volume_id)) ? <Waiting /> : <>
              {v.isbn13 && <Buy isbn={v.isbn13} />}
              <div className="mt-2"><OrderButton volume={v.volume_id} edition={v.edition_id} label={`${v.title}, ${v.label ?? `tome ${v.number}`}`} /></div>
            </>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Releases({ items, ordered }: { items: Release[]; ordered: Ordered }) {
  return (
    <ul className="rows">
      {items.map((r) => (
        <li key={`${r.volume_id}-${r.variant_id}`} className="row">
          <Cover volume={r.volume_id} title={r.title} number={r.number} />
          <div className="min-w-0">
            <p><strong className="text-next">{describeQcDate(r.released_on, r.precision === "day" ? "confirmed" : "month")}</strong> <span className="text-soft">{r.date_from === "Communauté" ? "selon deux lecteurs" : `selon ${r.date_from}`}</span></p>
            <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${r.volume_id}`}>{r.title}, {r.label ?? `tome ${r.number}`}</Link></h3>
            {r.edition_name !== "Simple" && <p className="text-soft">Édition {r.edition_name}</p>}
            {r.variant_name && <p className="text-soft">{r.variant_name}</p>}
            {ordered.has(keyOf(r.volume_id, r.variant_id)) ? <Waiting /> : r.isbn13 && <Buy isbn={r.isbn13} cents={r.price_cents} from={r.price_from} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

const NOTHING = { data: [], error: null };

export default async function ComingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, userId } = await viewer();
  const [releases, coming, next, follows, orders, cards] = await Promise.all([
    supabase.from("qc_releases").select("*").order("released_on").order("title").order("number").order("variant_id", { nullsFirst: true }).limit(500),
    // Les estimations et les dates personnelles restent derrière un compte.
    userId ? supabase.from("coming_volumes").select("*").order("qc_date").order("title").order("volume_id").limit(300) : NOTHING,
    userId ? supabase.from("my_next").select("*").order("expected_on", { nullsFirst: false }).order("title").order("edition_id").limit(200) : NOTHING,
    userId ? supabase.from("follow").select("edition_id") : NOTHING,
    userId ? supabase.from("book_order").select("volume_id, variant_id") : NOTHING,
    loadEditions().catch(() => []),
  ]);
  const error = releases.error ?? coming.error ?? next.error ?? follows.error ?? orders.error;
  if (error) throw error;
  const followed = new Set((follows.data as { edition_id: number }[]).map((f) => f.edition_id));
  const filter = readFilter(await searchParams), year = Number(todayInQuebec().slice(0, 4)), filtered = Object.keys(filter).length > 0;
  const only = <T extends { edition_id: number }>(rows: T[]) => filterRows(rows, cards, filter, year);
  const ids = new Set([...releases.data!, ...coming.data!, ...next.data!].map((r: { edition_id: number }) => r.edition_id));
  const mine = only(coming.data as Coming[]).filter((v) => v.followed || v.qc_date_status === "mine");
  const shown = new Set(mine.map((v) => v.volume_id));
  const ordered: Ordered = new Set((orders.data as { volume_id: number; variant_id: number | null }[]).map((o) => keyOf(o.volume_id, o.variant_id)));
  const all = only(releases.data as Release[]);
  const special = all.filter((r) => r.variant_id && followed.has(r.edition_id));
  const months = [...Map.groupBy(all.filter((r) => !followed.has(r.edition_id) && !shown.has(r.volume_id)), (r) => monthOf(r.released_on))];
  const waiting = only(next.data as Next[]);

  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-3xl space-y-10 px-4 pb-16">
        <div>
          <PageTitle tomo="a-venir">
            <h1 className="title">Sorties au Québec</h1>
            <p className="mt-1 text-soft">Les dates viennent des librairies et du distributeur d&apos;ici. Souvent, seul le mois est annoncé, et il peut encore changer.</p>
          </PageTitle>
          {userId && <p className="mt-2 text-soft">Tu vois une date en librairie? Note-la ici. Si deux personnes notent la même, tout le monde la voit.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <ShareLink path="/a-venir" title={TITLE} open={false} />
            {userId ? <a className="button-quiet self-start" href="https://www.leslibraires.ca/a-paraitre/" target="_blank" rel="noopener">Voir les dates sur leslibraires.ca</a>
              : <Link className="button-quiet self-start" href="/connexion">Suivre mes séries</Link>}
          </div>
          {all.length > 0 && <Disclosure />}
          <FilterBar path="/a-venir" cards={cards.filter((c) => ids.has(c.id))} filter={filter} year={year} count={all.length + mine.length + waiting.length} />
        </div>
        {userId && (!filtered || mine.length + special.length > 0) && (
          <section>
            <h2 className="subtitle">Dans tes séries</h2>
            {mine.length > 0 ? <Dated items={mine} ordered={ordered} /> : <p className="mt-2">Aucune date connue pour l&apos;instant.</p>}
            {special.length > 0 && <><h3 className="mt-6 font-bold">Leurs éditions spéciales</h3><Releases items={special} ordered={ordered} /></>}
          </section>
        )}
        {waiting.length > 0 && (
          <section>
            <h2 className="subtitle">Prochains tomes sans date</h2>
            <p className="mt-1 text-soft">La période est une estimation d&apos;après le rythme des derniers tomes. Elle tombe juste environ quatre fois sur cinq. Sans rythme régulier, on n&apos;estime rien.</p>
            <ul className="rows">
              {waiting.map((n) => (
                <li key={n.edition_id} className="row">
                  <Cover className="ghost" volume={n.last_volume} title={n.title} number={n.number} />
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/edition/${n.edition_id}`}>{n.title}, tome {n.number}</Link></h3>
                    {n.edition_name !== "Simple" && <p className="text-soft">Édition {n.edition_name}</p>}
                    <p>{n.expected_on ? `Au Québec ${describeExpected(n.expected_on)}` : "Date inconnue"}</p>
                    <NextForm edition={n.edition_id} number={n.number} title={n.title} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {userId && months.length > 0 && <p className="text-soft">Dans les autres séries, mois par mois :</p>}
        {months.map(([month, items]) => (
          <section key={month}>
            <h2 className="subtitle">{month}</h2>
            <Releases items={items} ordered={ordered} />
          </section>
        ))}
        {all.length === 0 && mine.length + waiting.length === 0 && <p>{filtered ? "Aucune sortie annoncée avec ces filtres." : "Aucune sortie annoncée pour l'instant."}</p>}
      </main>
    </>
  );
}
