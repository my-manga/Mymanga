import Link from "next/link";
import { toggleVersionWish, toggleWish } from "@/app/actions";
import { Buy, BuyByTitle } from "@/components/buy";
import { Cover } from "@/components/cover";
import { formatPrice } from "@/components/offer";
import { OrderButton } from "@/components/order";
import { formatRanges } from "@/lib/ranges";

export type Wish = { volume_id: number; edition_id: number; title: string; edition_name: string; number: number | null; label: string | null; isbn13: string | null; price_cents: number | null; price_from: string | null; variant_id: number | null; variant_name: string | null };
/** Tous les numéros entre le premier et le dernier : un trou dans la liste doit couper la plage. */
const every = (ns: number[]) => [...new Set([...ns, ...Array.from({ length: Math.floor(Math.max(...ns) - Math.min(...ns)) + 1 }, (_, i) => Math.floor(Math.min(...ns)) + i)])];
const nameOf = (w: Wish) => `${w.label ?? `tome ${w.number}`}${w.variant_name ? `, ${w.variant_name}` : ""}`;
const pageOf = (w: Wish) => `/tome/${w.volume_id}${w.variant_id ? "#versions" : ""}`;

function Remove({ wish }: { wish: Wish }) {
  return (
    <form action={wish.variant_id ? toggleVersionWish : toggleWish}>
      {wish.variant_id && <input type="hidden" name="variant" value={wish.variant_id} />}
      <input type="hidden" name="edition" value={wish.edition_id} />
      <input type="hidden" name="volume" value={wish.volume_id} />
      <input type="hidden" name="wished" value="1" />
      <button className="inline-flex min-h-11 cursor-pointer items-center text-soft underline underline-offset-4 hover:text-ink" aria-label={`Retirer ${wish.title}, ${nameOf(wish)} de mes envies`}>Retirer</button>
    </form>
  );
}

export const bySeries = (list: Wish[]) => [...Map.groupBy(list, (w) => w.edition_id).values()];

/** « 26 tomes dans 2 séries » */
export const countWishes = (list: Wish[]) => {
  const series = bySeries(list).length;
  return `${list.length === 1 ? "Un tome" : `${list.length} tomes`} dans ${series === 1 ? "une série" : `${series} séries`}`;
};

/** La même liste pour la personne et pour ses proches, qui n'y changent rien. */
export function WishList({ list, readOnly = false }: { list: Wish[]; readOnly?: boolean }) {
  return (
    <ul className="rows">
      {bySeries(list).map((group) => {
        const first = group[0]!;
        const numbers = group.filter((w) => w.number !== null).map((w) => Number(w.number));
        const plain = numbers.length === group.length && !group.some((w) => w.variant_id);
        return (
          <li key={first.edition_id} className="row">
            <Cover volume={first.volume_id} version={first.variant_id} title={first.title} number={first.number} />
            <div className="min-w-0">
              <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={group.length === 1 ? pageOf(first) : `/edition/${first.edition_id}`}>{first.title}{group.length === 1 && `, ${nameOf(first)}`}</Link></h2>
              {first.edition_name !== "Simple" && <p className="text-soft">Édition {first.edition_name}</p>}
              {group.length > 1 && <p>{group.length} tomes{plain && ` : ${formatRanges(numbers, every(numbers))}`}. Commence par le {nameOf(first)}.</p>}
              {first.isbn13 ? <Buy isbn={first.isbn13} cents={first.price_cents} from={first.price_from} /> : <BuyByTitle name={`${first.title} ${nameOf(first)}`} />}
              {!readOnly && <div className="my-2"><OrderButton volume={first.volume_id} edition={first.edition_id} variant={first.variant_id} label={`${first.title}, ${nameOf(first)}`} /></div>}
              {group.length === 1 ? !readOnly && <Remove wish={first} /> : (
                <details>
                  <summary className="min-h-11 cursor-pointer content-center font-bold">Voir les {group.length} tomes</summary>
                  <ul>
                    {group.map((w) => (
                      <li key={`${w.volume_id}-${w.variant_id}`} className="flex items-center justify-between gap-4 border-t border-line">
                        <Link className="inline-flex min-h-11 items-center first-letter:uppercase underline-offset-4 hover:underline" href={pageOf(w)}>{nameOf(w)}{w.price_cents ? `, ${formatPrice(w.price_cents)}` : ""}</Link>
                        {!readOnly && <Remove wish={w} />}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
