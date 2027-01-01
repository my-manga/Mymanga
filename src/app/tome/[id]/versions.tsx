import { addVersion, removeCopy, toggleVersionWish, withdrawVersion } from "@/app/actions";
import { Buy } from "@/components/buy";
import { Cover } from "@/components/cover";
import { OrderButton } from "@/components/order";
import { describeQcDate, isRecent } from "@/lib/dates";
import { STANDARD, type Version } from "@/lib/versions";
import { VersionForm } from "./version-form";

export type Copy = { id: number; variant_id: number | null };
type Props = {
  volume: { id: number; edition: number; title: string; number: number | null; isbn?: string };
  versions: Version[]; copies: Copy[]; wished: number[]; ordered: (number | null)[]; visitor: boolean;
};

const euros = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "EUR", currencyDisplay: "narrowSymbol" });
const link = "inline-flex min-h-11 cursor-pointer items-center text-soft underline underline-offset-4 hover:text-ink";

export function Versions({ volume, versions, copies, wished, ordered, visitor }: Props) {
  if (visitor && !versions.length) return null;
  const hasStandard = copies.some((c) => c.variant_id === null);
  const rows: (Version | null)[] = versions.length ? [null, ...versions] : [];
  return (
    <section id="versions" className="scroll-mt-6">
      <h2 className="subtitle">Versions</h2>
      {rows.length > 0 ? <p className="mt-1">C&apos;est le même tome, présenté autrement. Une seule suffit pour compléter ta série.</p>
        : <p className="mt-1">Aucun collector ni jaquette alternative connus pour ce tome.</p>}
      {rows.length > 0 && <ul className="mt-4 space-y-6">
        {rows.map((v) => {
          const name = v?.name ?? STANDARD;
          const mine = copies.filter((c) => c.variant_id === (v?.id ?? null));
          const fields = (
            <>
              <input type="hidden" name="edition" value={volume.edition} />
              <input type="hidden" name="volume" value={volume.id} />
              {v && <input type="hidden" name="variant" value={v.id} />}
            </>
          );
          const label = <span className="sr-only"> : {name}</span>;
          const coming = !mine.length && ordered.includes(v?.id ?? null);
          const isbn = v ? v.isbn13 : volume.isbn;
          return (
            <li key={v?.id ?? 0} className="flex items-start gap-4">
              <Cover className={`w-20 shrink-0 sm:w-24 ${visitor || mine.length ? "" : "ghost"}`} volume={v ? null : volume.id} version={v?.id} title={volume.title} number={volume.number} />
              <div className="min-w-0 flex-1">
                <h3 className="flex flex-wrap items-center gap-x-2 text-lg font-bold">
                  <span className="min-w-0 break-words">{name}</span>
                  {mine.length > 0 && <span className="rounded-full bg-next px-2.5 py-0.5 text-sm text-paper">{mine.length > 1 ? `Tu en as ${mine.length}` : "Tu l'as"}</span>}
                  {coming && <span className="rounded-full bg-next px-2.5 py-0.5 text-sm text-paper">Commandé</span>}
                </h3>
                {v?.contents && <p className="break-words">{v.contents}</p>}
                <p className="text-soft">{[v?.published_year, isbn ? `ISBN ${isbn}` : v && "même ISBN que la standard, ou inconnu", v?.list_price_eur && `${euros.format(v.list_price_eur)} en France`].filter(Boolean).join(", ")}</p>
                {v?.qc_date && <p>Au Québec : {describeQcDate(v.qc_date, v.qc_precision === "month" ? "month" : "confirmed")}, selon {v.qc_from}</p>}
                {v?.proposed_by && <p className="text-soft">Ta proposition. Personne d&apos;autre ne la voit avant qu&apos;on l&apos;ait vérifiée.</p>}
                {!visitor && <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {mine.length > 0 ? (
                    <form action={removeCopy}>{fields}<input type="hidden" name="copy" value={mine[0]!.id} /><button className={link}>Retirer de ma collection{label}</button></form>
                  ) : v && hasStandard ? (
                    <>
                      <form action={addVersion}>{fields}<input type="hidden" name="replace" value="1" /><button className="button">C&apos;est la mienne{label}</button></form>
                      <form action={addVersion}>{fields}<button className="button-quiet">J&apos;ai les deux{label}</button></form>
                    </>
                  ) : <form action={addVersion}>{fields}<button className={copies.length ? "button-quiet" : "button"}>{copies.length ? "Je l'ai aussi" : "Je l'ai"}{label}</button></form>}
                  {v && !mine.length && !coming && <OrderButton className={link} volume={volume.id} edition={volume.edition} variant={v.id} label={name} />}
                  {v && !mine.length && !coming && (
                    <form action={toggleVersionWish}>{fields}<input type="hidden" name="wished" value={wished.includes(v.id) ? "1" : "0"} /><button className={link}>{wished.includes(v.id) ? "Retirer de mes envies" : "Ajouter à mes envies"}{label}</button></form>
                  )}
                  {v?.proposed_by && <form action={withdrawVersion}>{fields}<button className={link}>Effacer ma proposition{label}</button></form>}
                </div>}
                {v?.isbn13 && !mine.length && !coming && <Buy isbn={v.isbn13} cents={isRecent(v.qc_checked_at) ? v.qc_price_cents : null} from={v.qc_from} />}
              </div>
            </li>
          );
        })}
      </ul>}
      {!visitor && <VersionForm volume={volume.id} edition={volume.edition} hasStandard={hasStandard} />}
    </section>
  );
}
