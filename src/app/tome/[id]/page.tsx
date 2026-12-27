import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { giveBack, toggleRead, toggleVolume } from "@/app/actions";
import { Buy, Disclosure } from "@/components/buy";
import { Backdrop, Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { Offer } from "@/components/offer";
import { describeQcDate, formatDay } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import type { VolumeQc } from "@/lib/types";
import { DateForm } from "./date-form";
import { LendForm } from "./lend-form";

export const metadata: Metadata = { title: "Fiche du tome" };

type Volume = {
  id: number; number: number | null; label: string | null; copy: { id: number; lent_to: string | null; lent_on: string | null }[]; reading: { read_on: string | null }[]; volume_isbn: { isbn13: string; published_year: number | null }[];
  edition: { id: number; name: string; publisher: { name: string }; series: { title: string } };
  offer: { price_cents: number | null; url: string; checked_at: string; retailer: { name: string } }[];
};

export default async function VolumePage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireUser();
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const [volume, qc, best] = await Promise.all([
    supabase.from("volume").select("id, number, label, copy(id, lent_to, lent_on), reading(read_on), volume_isbn(isbn13, published_year), edition(id, name, publisher(name), series(title)), offer(price_cents, url, checked_at, retailer(name))").eq("id", id).maybeSingle(),
    supabase.from("volume_qc").select("volume_id, qc_date, qc_date_status, upcoming").eq("volume_id", id).maybeSingle(),
    supabase.from("best_isbn").select("isbn13").eq("volume_id", id).maybeSingle(),
  ]);
  const error = volume.error ?? qc.error ?? best.error;
  if (error) throw error;
  if (!volume.data || !qc.data) notFound();
  const v = volume.data as unknown as Volume;
  const date = qc.data as VolumeQc;
  const owned = v.copy.length > 0;
  const read = v.reading.length > 0;
  const isbn = best.data?.isbn13 as string | undefined;
  const others = v.volume_isbn.filter((i) => i.isbn13 !== isbn);
  // Ces deux marchands ont leurs propres boutons : ici, seulement les prix relevés ailleurs.
  const offers = v.offer.filter((o) => !/^(leslibraires|amazon)/i.test(o.retailer.name)).toSorted((a, b) => (a.price_cents ?? Infinity) - (b.price_cents ?? Infinity));

  return (
    <>
      <Header />
      <main className="mx-auto max-w-4xl gap-10 px-4 pb-16 md:grid md:grid-cols-[18rem_1fr]">
        <Backdrop volume={v.id} />
        <div>
          <Cover className="mx-auto w-52 md:w-full" volume={v.id} title={v.edition.series.title} number={v.number} large eager />
          <p className="mt-3 text-center text-xs text-soft">Couvertures : Bibliothèque nationale de France</p>
        </div>
        <div className="mt-6 space-y-7 md:mt-0">
        <div>
          <h1 className="title leading-tight">{v.edition.series.title}, {v.label ?? `tome ${v.number}`}</h1>
          <p className="mt-1 text-lg text-soft">{v.edition.publisher.name}{v.edition.name !== "Simple" && `, édition ${v.edition.name}`}</p>
        </div>
        <div className={`rounded-2xl p-5 ${owned ? "bg-ink text-paper" : date.upcoming ? "bg-next text-paper" : "bg-sheet"}`}>
          <p className="subtitle text-2xl">{owned ? "Tu l'as" : date.upcoming ? "À venir" : "Tu ne l'as pas"}</p>
          <p className="mt-1">{date.qc_date_status === "unknown" ? "Date au Québec inconnue" : `Au Québec : ${describeQcDate(date.qc_date, date.qc_date_status)}`}</p>
          {read && <p className="mt-1">Tu l&apos;as lu{v.reading[0]!.read_on && `, noté le ${formatDay(v.reading[0]!.read_on)}`}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
        <form action={toggleVolume}>
          <input type="hidden" name="edition" value={v.edition.id} />
          <input type="hidden" name="volume" value={v.id} />
          <input type="hidden" name="owned" value={owned ? "1" : "0"} />
          <button className={owned ? "button-quiet" : "button"}>{owned ? "Retirer de ma collection" : "Ajouter à ma collection"}</button>
        </form>
        <form action={toggleRead}>
          <input type="hidden" name="edition" value={v.edition.id} />
          <input type="hidden" name="volume" value={v.id} />
          <input type="hidden" name="read" value={read ? "1" : "0"} />
          <button className="button-quiet">{read ? "Marquer comme non lu" : "Je l'ai lu"}</button>
        </form>
        </div>
        {date.qc_date_status !== "confirmed" && <section>
          <h2 className="subtitle">Date de sortie</h2>
          <DateForm volume={v.id} date={date.qc_date_status === "mine" ? date.qc_date : null} />
        </section>}
        {owned && (
          <section>
            <h2 className="subtitle">Prêt</h2>
            {v.copy.filter((c) => c.lent_to).map((c) => (
              <form key={c.id} action={giveBack} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <input type="hidden" name="volume" value={v.id} />
                <input type="hidden" name="copy" value={c.id} />
                <p className="break-words">Prêté à <strong>{c.lent_to}</strong> le {formatDay(c.lent_on!)}</p>
                <button className="button-quiet">On me l&apos;a rendu</button>
              </form>
            ))}
            {v.copy.some((c) => !c.lent_to) && <LendForm volume={v.id} />}
          </section>
        )}
        <section>
          <h2 className="subtitle">Acheter</h2>
          {isbn ? (
            <div className="mt-2 space-y-2">
              <Buy isbn={isbn} primary={!owned} />
              <p>Sur leslibraires.ca, tu choisis ta librairie indépendante.</p>
              {others.length > 0 && (
                <ul className="space-y-2">{others.map((i) => (
                  <li key={i.isbn13}>
                    <p>Autre version{i.published_year ? `, ${i.published_year}` : ""} ({i.isbn13})</p>
                    <Buy isbn={i.isbn13} />
                  </li>
                ))}</ul>
              )}
              <Disclosure />
            </div>
          ) : <p className="mt-1">On n&apos;a pas encore l&apos;ISBN de ce tome.</p>}
          {offers.length > 0 && (
            <ul className="mt-4">{offers.map((o) => (
              <li key={o.url}>
                <Offer url={o.url} retailer={o.retailer.name} cents={o.price_cents} />
                <p className="text-soft">Vérifié le {new Date(o.checked_at).toLocaleDateString("fr-CA", { dateStyle: "long", timeZone: "America/Toronto" })}, avant taxes</p>
              </li>
            ))}</ul>
          )}
        </section>
        {isbn && <p>ISBN : {isbn}</p>}
        <Link className="inline-flex min-h-11 items-center underline" href={`/edition/${v.edition.id}`}>Voir tous mes tomes de cette série</Link>
        </div>
      </main>
    </>
  );
}
