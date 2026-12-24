import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { toggleVolume } from "@/app/actions";
import { Header } from "@/components/header";
import { Offer } from "@/components/offer";
import { describeQcDate } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import type { VolumeQc } from "@/lib/types";

export const metadata: Metadata = { title: "Fiche du tome" };

type Volume = {
  id: number; number: number | null; label: string | null; copy: { id: number }[]; volume_isbn: { isbn13: string }[];
  edition: { id: number; name: string; publisher: { name: string }; series: { title: string } };
  offer: { price_cents: number | null; url: string; checked_at: string; retailer: { name: string } }[];
};

export default async function VolumePage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireUser();
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const [volume, qc] = await Promise.all([
    supabase.from("volume").select("id, number, label, copy(id), volume_isbn(isbn13), edition(id, name, publisher(name), series(title)), offer(price_cents, url, checked_at, retailer(name))").eq("id", id).maybeSingle(),
    supabase.from("volume_qc").select("volume_id, qc_date, qc_date_status, upcoming").eq("volume_id", id).maybeSingle(),
  ]);
  const error = volume.error ?? qc.error;
  if (error) throw error;
  if (!volume.data || !qc.data) notFound();
  const v = volume.data as unknown as Volume;
  const date = qc.data as VolumeQc;
  const owned = v.copy.length > 0;
  const offers = v.offer.toSorted((a, b) => (a.price_cents ?? Infinity) - (b.price_cents ?? Infinity));

  return (
    <>
      <Header />
      <main className="mx-auto max-w-xl space-y-7 px-4 pb-16">
        <div>
          <h1 className="font-display text-3xl leading-tight">{v.edition.series.title}, {v.label ?? `tome ${v.number}`}</h1>
          <p className="mt-1 text-lg text-soft">{v.edition.publisher.name}{v.edition.name !== "Simple" && `, édition ${v.edition.name}`}</p>
        </div>
        <div className={`p-5 ${owned ? "bg-ink text-sheet" : date.upcoming ? "bg-next" : "border-2 border-dashed border-ink"}`}>
          <p className="font-display text-2xl">{owned ? "Tu l'as" : date.upcoming ? "À venir" : "Tu ne l'as pas"}</p>
          <p className="mt-1">{date.qc_date_status === "unknown" ? "Date au Québec inconnue" : `Au Québec : ${describeQcDate(date.qc_date, date.qc_date_status)}`}</p>
        </div>
        <form action={toggleVolume}>
          <input type="hidden" name="edition" value={v.edition.id} />
          <input type="hidden" name="volume" value={v.id} />
          <input type="hidden" name="owned" value={owned ? "1" : "0"} />
          <button className={owned ? "button-quiet" : "button"}>{owned ? "Retirer de ma collection" : "Ajouter à ma collection"}</button>
        </form>
        <section>
          <h2 className="text-xl font-bold">En librairie</h2>
          {offers.length === 0 ? <p className="mt-1">Aucun prix connu pour ce tome.</p> : (
            <ul>{offers.map((o) => (
              <li key={o.url}>
                <Offer url={o.url} retailer={o.retailer.name} cents={o.price_cents} />
                <p className="text-soft">Vérifié le {new Date(o.checked_at).toLocaleDateString("fr-CA", { dateStyle: "long", timeZone: "America/Toronto" })}, avant taxes</p>
              </li>
            ))}</ul>
          )}
        </section>
        {v.volume_isbn.length > 0 && <p>ISBN : {v.volume_isbn.map((i) => i.isbn13).join(", ")}</p>}
        <Link className="inline-flex min-h-11 items-center underline" href={`/edition/${v.edition.id}`}>Voir tous mes tomes de cette série</Link>
      </main>
    </>
  );
}
