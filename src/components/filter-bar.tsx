import Link from "next/link";
import { activeOf, facetsOf, hrefOf, type EditionCard, type Filter } from "@/lib/filter";
import { FilterForm } from "./filter-form";

const pill = "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line font-bold text-soft hover:text-ink aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:text-paper";

/**
 * Recherche, première lettre et filtres, pareils sur toutes les listes.
 * « cards » : seulement les éditions de la page, pour n'offrir que des choix qui donnent quelque chose.
 * « kept » : les autres réglages de la page, à garder dans l'adresse. « own » : ceux que « children » met déjà dans le formulaire.
 */
export function FilterBar({ path, cards, filter, year, count, kept = {}, own = [], children }: { path: string; cards: EditionCard[]; filter: Filter; year: number; count: number; kept?: Record<string, string>; own?: string[]; children?: React.ReactNode }) {
  const active = Object.keys(filter).length > 0;
  if (cards.length < 8 && !active && !own.length) return null; // une courte liste se lit d'un coup d'œil
  const facets = facetsOf(cards, filter, year);
  const href = (extra: Record<string, string | undefined>) => hrefOf(path, filter, { ...kept, ...extra });
  return (
    <div>
      <FilterForm path={path} filter={filter} facets={facets} kept={Object.fromEntries(Object.entries(kept).filter(([k]) => !own.includes(k)))} count={count} more={children} />
      {(facets.letters.length > 1 || filter.lettre) && (
        <nav aria-label="Première lettre" className="rail mt-3 gap-1.5">
          {[...new Set([...facets.letters, ...(filter.lettre ? [filter.lettre] : [])])].sort().map((l) => (
            <Link key={l} scroll={false} prefetch={false} href={href({ lettre: l === filter.lettre ? undefined : l })} aria-current={l === filter.lettre ? "true" : undefined}
              aria-label={l === "0" ? "Chiffres" : l.toUpperCase()} className={`${pill} min-w-11 px-3`}>{l === "0" ? "0-9" : l.toUpperCase()}</Link>
          ))}
        </nav>
      )}
      {active && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {activeOf(filter, facets).map(({ field, name }) => (
            <Link key={field} scroll={false} prefetch={false} href={href({ [field]: undefined })} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-next px-4 font-bold text-paper hover:bg-ink">
              <span className="sr-only">Retirer le filtre </span>{name}<svg aria-hidden viewBox="0 0 12 12" className="size-3 stroke-current" strokeWidth="2" strokeLinecap="round"><path d="m2 2 8 8m0-8-8 8" /></svg>
            </Link>
          ))}
          {Object.keys(filter).length > 1 && <Link scroll={false} prefetch={false} href={hrefOf(path, {}, kept)} className="inline-flex min-h-11 items-center px-2 underline underline-offset-4">Tout effacer</Link>}
        </div>
      )}
    </div>
  );
}
