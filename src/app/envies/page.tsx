import type { Metadata } from "next";
import Link from "next/link";
import { toggleWish } from "@/app/actions";
import { Buy, BuyByTitle, Disclosure } from "@/components/buy";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { formatPrice } from "@/components/offer";
import { formatRanges } from "@/lib/ranges";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Mes envies" };

type Wish = { volume_id: number; edition_id: number; title: string; edition_name: string; number: number | null; label: string | null; isbn13: string | null; price_cents: number | null; price_from: string | null };
/** Tous les numéros entre le premier et le dernier : un trou dans la liste doit couper la plage. */
const every = (ns: number[]) => [...new Set([...ns, ...Array.from({ length: Math.floor(Math.max(...ns) - Math.min(...ns)) + 1 }, (_, i) => Math.floor(Math.min(...ns)) + i)])];
const nameOf = (w: Wish) => w.label ?? `tome ${w.number}`;

function Remove({ wish }: { wish: Wish }) {
  return (
    <form action={toggleWish}>
      <input type="hidden" name="edition" value={wish.edition_id} />
      <input type="hidden" name="volume" value={wish.volume_id} />
      <input type="hidden" name="wished" value="1" />
      <button className="inline-flex min-h-11 cursor-pointer items-center text-soft underline underline-offset-4 hover:text-ink" aria-label={`Retirer ${wish.title}, ${nameOf(wish)} de mes envies`}>Retirer</button>
    </form>
  );
}

export default async function WishesPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("my_wishes").select("*").order("title").order("edition_id").order("number").order("volume_id");
  if (error) throw error;
  const list = data as Wish[];
  const groups = [...Map.groupBy(list, (w) => w.edition_id).values()];
  const priced = list.filter((w) => w.price_cents);
  const total = priced.reduce((sum, w) => sum + w.price_cents!, 0);
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        <div>
          <h1 className="title">Mes envies</h1>
          {list.length === 0 ? (
            <div className="mt-3 space-y-4">
              <p className="text-lg">Ta liste est vide. Ouvre une série ou un tome, puis touche « Ajouter à mes envies ».</p>
              <Link className="button" href="/catalogue">Ouvrir le catalogue</Link>
            </div>
          ) : (
            <>
              <p className="mt-2 text-lg">{list.length === 1 ? "Un tome" : `${list.length} tomes`} dans {groups.length === 1 ? "une série" : `${groups.length} séries`}. Un tome ajouté à ta collection sort de la liste tout seul.</p>
              {priced.length > 1 && <p className="mt-2">{priced.length === list.length ? `Ces ${list.length} tomes` : `Les ${priced.length} tomes dont on a le prix`} coûtent <strong>{formatPrice(total)}</strong> avant taxes.</p>}
              <Disclosure />
            </>
          )}
        </div>
        <ul className="rows">
          {groups.map((group) => {
            const first = group[0]!;
            const numbers = group.filter((w) => w.number !== null).map((w) => Number(w.number));
            return (
              <li key={first.edition_id} className="row">
                <Cover volume={first.volume_id} title={first.title} number={first.number} />
                <div className="min-w-0">
                  <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={group.length === 1 ? `/tome/${first.volume_id}` : `/edition/${first.edition_id}`}>{first.title}{group.length === 1 && `, ${nameOf(first)}`}</Link></h2>
                  {first.edition_name !== "Simple" && <p className="text-soft">Édition {first.edition_name}</p>}
                  {group.length > 1 && <p>{group.length} tomes{numbers.length === group.length && ` : ${formatRanges(numbers, every(numbers))}`}. Commence par le {nameOf(first)}.</p>}
                  {first.isbn13 ? <Buy isbn={first.isbn13} cents={first.price_cents} from={first.price_from} /> : <BuyByTitle name={`${first.title} ${nameOf(first)}`} />}
                  {group.length === 1 ? <Remove wish={first} /> : (
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center font-bold">Voir les {group.length} tomes</summary>
                      <ul>
                        {group.map((w) => (
                          <li key={w.volume_id} className="flex items-center justify-between gap-4 border-t border-line">
                            <Link className="inline-flex min-h-11 items-center first-letter:uppercase underline-offset-4 hover:underline" href={`/tome/${w.volume_id}`}>{nameOf(w)}{w.price_cents ? `, ${formatPrice(w.price_cents)}` : ""}</Link>
                            <Remove wish={w} />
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
      </main>
    </>
  );
}
