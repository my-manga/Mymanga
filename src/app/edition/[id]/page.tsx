import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { followEdition, toggleVolume, unfollowEdition } from "@/app/actions";
import { Header } from "@/components/header";
import { describeQcDate } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import type { VolumeQc } from "@/lib/types";
import { RangeForm } from "./range-form";

export const metadata: Metadata = { title: "Mes tomes" };

type Edition = { id: number; name: string; publisher: { name: string }; series: { title: string }; follow: { edition_id: number }[] };

export default async function EditionPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireUser();
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const [edition, volumes, dates] = await Promise.all([
    supabase.from("edition").select("id, name, publisher(name), series(title), follow(edition_id)").eq("id", id).maybeSingle(),
    supabase.from("volume").select("id, number, label, copy(id)").eq("edition_id", id).order("number"),
    supabase.from("volume_qc").select("volume_id, qc_date, qc_date_status, upcoming").eq("edition_id", id),
  ]);
  const error = edition.error ?? volumes.error ?? dates.error;
  if (error) throw error;
  if (!edition.data) notFound();
  const e = edition.data as unknown as Edition;
  const qc = new Map((dates.data as VolumeQc[]).map((d) => [d.volume_id, d]));
  const list = volumes.data!.map((v) => ({
    id: v.id as number, name: v.label ?? `Tome ${v.number}`, short: v.number ?? "HS",
    owned: v.copy.length > 0, qc: qc.get(v.id),
  }));
  const coming = list.filter((v) => !v.owned && v.qc?.upcoming);

  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl space-y-8 px-4 pb-16">
        <div>
          <h1 className="font-display text-3xl leading-tight">{e.series.title}</h1>
          <p className="mt-1 text-lg text-soft">{e.publisher.name}{e.name !== "Simple" && `, édition ${e.name}`}</p>
          <p className="mt-2 text-lg">Tu as {list.filter((v) => v.owned).length} des {list.length} tomes au catalogue.</p>
        </div>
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
        {list.length > 0 && <RangeForm edition={e.id} />}
        <section>
          <h2 className="font-bold">Touche un tome pour l&apos;ajouter ou le retirer</h2>
          <ul className="mt-3 flex flex-wrap gap-x-1 gap-y-3">
            {list.map((v) => (
              <li key={v.id}>
                <form action={toggleVolume}>
                  <input type="hidden" name="edition" value={e.id} />
                  <input type="hidden" name="volume" value={v.id} />
                  <input type="hidden" name="owned" value={v.owned ? "1" : "0"} />
                  <button aria-pressed={v.owned} aria-label={v.name}
                    className={`spine flex h-20 w-11 cursor-pointer items-end justify-center pb-2 text-sm font-bold tabular-nums ${v.owned ? "spine-owned" : v.qc?.upcoming ? "spine-next" : "spine-missing"}`}>
                    {v.short}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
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
