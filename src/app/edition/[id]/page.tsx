import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addNextVolume, followEdition, toggleRead, toggleVolume, unfollowEdition } from "@/app/actions";
import { Backdrop, Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { Shelf } from "@/components/shelf";
import { describeQcDate } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import type { VolumeQc } from "@/lib/types";
import { RangeForm } from "./range-form";

export const metadata: Metadata = { title: "Mes tomes" };

type Edition = { id: number; name: string; publisher: { name: string }; series: { title: string }; follow: { edition_id: number }[] };

export default async function EditionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ vue?: string | string[]; limite?: string | string[] }> }) {
  const { supabase } = await requireUser();
  const { id } = await params;
  const { vue, limite } = await searchParams;
  const view = vue === "lecture" || vue === "fiches" ? vue : "tomes";
  const reading = view === "lecture";
  if (!/^\d{1,15}$/.test(id)) notFound();
  const [edition, volumes, dates] = await Promise.all([
    supabase.from("edition").select("id, name, publisher(name), series(title), follow(edition_id)").eq("id", id).maybeSingle(),
    supabase.from("volume").select("id, number, label, copy(id), reading(read_on)").eq("edition_id", id).order("number"),
    supabase.from("volume_qc").select("volume_id, qc_date, qc_date_status, upcoming").eq("edition_id", id),
  ]);
  const error = edition.error ?? volumes.error ?? dates.error;
  if (error) throw error;
  if (!edition.data) notFound();
  const e = edition.data as unknown as Edition;
  const qc = new Map((dates.data as VolumeQc[]).map((d) => [d.volume_id, d]));
  const list = volumes.data!.map((v) => ({
    id: v.id as number, number: v.number as number | null, name: v.label ?? `Tome ${v.number}`, short: v.number ?? "HS",
    owned: v.copy.length > 0, read: v.reading.length > 0, qc: qc.get(v.id),
  }));
  const next = Math.floor(Math.max(0, ...volumes.data!.map((v) => Number(v.number)))) + 1;
  const numbered = list.filter((v) => v.number !== null);
  const mine = numbered.filter((v) => v.owned);
  const front = (mine.length ? mine : numbered.length ? numbered : list).slice(-3).reverse();
  const coming = list.filter((v) => !v.owned && v.qc?.upcoming);

  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl space-y-8 px-4 pb-16">
        <div className="flex items-end gap-5 sm:gap-8">
          <Backdrop volume={front.map((v) => v.id)} />
          <Cover className="w-32 shrink-0 sm:w-48" volume={front.map((v) => v.id)} title={e.series.title} number={front[0]?.number} large eager />
          <div className="min-w-0 flex-1">
            <h1 className="title leading-tight">{e.series.title}</h1>
            <p className="mt-1 text-soft">{e.publisher.name}{e.name !== "Simple" && `, édition ${e.name}`}</p>
            <p className="mt-3 mb-3 sm:text-lg">Tu as {list.filter((v) => v.owned).length} des {list.length} tomes au catalogue{list.some((v) => v.read) && ` et tu en as lu ${list.filter((v) => v.read).length}`}.</p>
            <Shelf numbers={numbered.map((v) => v.number!)} owned={numbered.filter((v) => v.owned).map((v) => v.number!)} upcoming={numbered.filter((v) => v.qc?.upcoming).map((v) => v.number!)} />
          </div>
        </div>
        <nav aria-label="Que veux-tu faire?" className="grid max-w-md grid-cols-3 rounded-full bg-sheet p-1">
          {([["Mes tomes", "tomes"], ["Ma lecture", "lecture"], ["Fiches", "fiches"]] as const).map(([name, key]) => (
            <Link key={key} scroll={false} href={`/edition/${e.id}${key === "tomes" ? "" : `?vue=${key}`}`} aria-current={view === key ? "page" : undefined}
              className="flex min-h-11 items-center justify-center rounded-full font-bold text-soft hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper">{name}</Link>
          ))}
        </nav>
        {e.follow.length === 0 && (
          <form action={followEdition}>
            <input type="hidden" name="edition" value={e.id} />
            <button className="button">Suivre cette série</button>
          </form>
        )}
        {coming.length > 0 && (
          <section className="rounded-2xl bg-next px-5 py-4 text-paper">
            <h2 className="font-bold">À venir au Québec</h2>
            <ul>{coming.map((v) => <li key={v.id}><Link className="underline underline-offset-4" href={`/tome/${v.id}`}>{v.name}</Link> : {describeQcDate(v.qc!.qc_date, v.qc!.qc_date_status)}</li>)}</ul>
          </section>
        )}
        {list.length > 0 && view !== "fiches" && <RangeForm key={String(reading)} edition={e.id} reading={reading} />}
        <section>
          <h2 className="subtitle">{view === "fiches" ? "Ouvre un tome pour l'acheter, le prêter ou noter sa date" : reading ? "Touche un tome quand tu l'as lu" : "Touche un tome pour l'ajouter ou le retirer"}</h2>
          <ul className="mt-4 grid grid-cols-4 gap-x-3 gap-y-4 min-[480px]:grid-cols-5 md:grid-cols-8 lg:grid-cols-10">
            {list.map((v) => {
              const face = (
                <>
                  <Cover className={v.owned || (reading && v.read) ? "" : "ghost"} volume={v.id} title={e.series.title} number={v.short} />
                  <span className="mt-1.5 flex items-center justify-center gap-1.5 text-sm font-bold tabular-nums">
                    {v.short}
                    {(reading ? v.read : v.owned) && <svg aria-hidden viewBox="0 0 12 12" className={`size-4 rounded-full stroke-paper p-0.5 ${reading ? "bg-obi" : "bg-next"}`}><path d="m2.5 6.3 2.3 2.3 4.7-5" fill="none" strokeWidth="2" /></svg>}
                    {!v.owned && v.qc?.upcoming && <span className="rounded-full bg-next px-1.5 text-xs text-paper">à venir</span>}
                  </span>
                </>
              );
              return (
                <li key={v.id}>
                  {view === "fiches" ? <Link className="block" aria-label={v.name} href={`/tome/${v.id}`}>{face}</Link> : (
                    <form action={reading ? toggleRead : toggleVolume}>
                      <input type="hidden" name="edition" value={e.id} />
                      <input type="hidden" name="volume" value={v.id} />
                      <input type="hidden" name="owned" value={v.owned ? "1" : "0"} />
                      <input type="hidden" name="read" value={v.read ? "1" : "0"} />
                      <button aria-pressed={reading ? v.read : v.owned} aria-label={reading ? `${v.name}, lu` : v.name} className="block w-full cursor-pointer">{face}</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        {view === "tomes" && list.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-bold">Le tome {next} est sorti ou annoncé?</h2>
            <p>Le catalogue a parfois du retard. Ajoute-le pour tout le monde, puis note sa date si tu la connais.</p>
            {limite && <p role="alert" className="font-bold text-obi">Tu as déjà ajouté trois tomes à cette série ce mois-ci. Réessaie plus tard.</p>}
            <form action={addNextVolume}>
              <input type="hidden" name="edition" value={e.id} />
              <input type="hidden" name="number" value={next} />
              <button className="button-quiet">Ajouter le tome {next} au catalogue</button>
            </form>
          </section>
        )}
        {e.follow.length > 0 && !list.some((v) => v.owned) && (
          <form action={unfollowEdition}>
            <input type="hidden" name="edition" value={e.id} />
            <button className="button-quiet">Ne plus suivre cette série</button>
          </form>
        )}
      </main>
    </>
  );
}
