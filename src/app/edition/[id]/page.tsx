import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addNextVolume, followEdition, toggleRead, toggleVolume, unfollowEdition } from "@/app/actions";
import { Header } from "@/components/header";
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
  const reading = vue === "lecture";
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
    id: v.id as number, name: v.label ?? `Tome ${v.number}`, short: v.number ?? "HS",
    owned: v.copy.length > 0, read: v.reading.length > 0, qc: qc.get(v.id),
  }));
  const next = Math.floor(Math.max(0, ...volumes.data!.map((v) => Number(v.number)))) + 1;
  const coming = list.filter((v) => !v.owned && v.qc?.upcoming);

  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl space-y-8 px-4 pb-16">
        <div>
          <h1 className="font-display text-3xl leading-tight">{e.series.title}</h1>
          <p className="mt-1 text-lg text-soft">{e.publisher.name}{e.name !== "Simple" && `, édition ${e.name}`}</p>
          <p className="mt-2 text-lg">Tu as {list.filter((v) => v.owned).length} des {list.length} tomes au catalogue{list.some((v) => v.read) && ` et tu en as lu ${list.filter((v) => v.read).length}`}.</p>
        </div>
        <nav aria-label="Que veux-tu noter?" className="flex border-b-2 border-ink">
          {([["Mes tomes", false], ["Ma lecture", true]] as const).map(([name, on]) => (
            <Link key={name} scroll={false} href={`/edition/${e.id}${on ? "?vue=lecture" : ""}`} aria-current={reading === on ? "page" : undefined}
              className="flex min-h-11 items-center px-5 font-bold underline-offset-4 hover:underline aria-[current=page]:bg-ink aria-[current=page]:text-sheet">{name}</Link>
          ))}
        </nav>
        {e.follow.length === 0 && (
          <form action={followEdition}>
            <input type="hidden" name="edition" value={e.id} />
            <button className="button">Suivre cette série</button>
          </form>
        )}
        {coming.length > 0 && (
          <section className="bg-next px-4 py-3">
            <h2 className="font-bold">À venir au Québec</h2>
            <ul>{coming.map((v) => <li key={v.id}><Link className="underline underline-offset-4" href={`/tome/${v.id}`}>{v.name}</Link> : {describeQcDate(v.qc!.qc_date, v.qc!.qc_date_status)}</li>)}</ul>
          </section>
        )}
        {list.length > 0 && <RangeForm key={String(reading)} edition={e.id} reading={reading} />}
        <section>
          <h2 className="font-bold">{reading ? "Touche un tome quand tu l'as lu" : "Touche un tome pour l'ajouter ou le retirer"}</h2>
          <ul className="mt-3 flex flex-wrap gap-x-1 gap-y-3">
            {list.map((v) => (
              <li key={v.id}>
                <form action={reading ? toggleRead : toggleVolume}>
                  <input type="hidden" name="edition" value={e.id} />
                  <input type="hidden" name="volume" value={v.id} />
                  <input type="hidden" name="owned" value={v.owned ? "1" : "0"} />
                  <input type="hidden" name="read" value={v.read ? "1" : "0"} />
                  <button aria-pressed={reading ? v.read : v.owned} aria-label={reading ? `${v.name}, lu` : v.name}
                    className={`spine flex h-20 w-11 cursor-pointer items-end justify-center pb-2 text-sm font-bold tabular-nums ${reading && v.read ? "spine-read" : v.owned ? "spine-owned" : v.qc?.upcoming ? "spine-next" : "spine-missing"}`}>
                    {v.short}
                  </button>
                </form>
              </li>
            ))}
          </ul>
          {reading && <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
            {[["spine-read", "Lu"], ["spine-owned", "À lire"], ["spine-missing", "Tu ne l'as pas"]].map(([c, t]) => (
              <span key={c} className="flex items-center gap-2"><span aria-hidden className={`spine h-5 w-3 ${c}`} />{t}</span>))}
          </p>}
        </section>
        {!reading && list.length > 0 && (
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
