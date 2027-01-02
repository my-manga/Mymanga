import Link from "next/link";
import { describeQcDate } from "@/lib/dates";
import type { Popular, Row } from "@/lib/popular";
import { slugify } from "@/lib/text";
import { Rail } from "./popular-rail";

const ALL = "inline-flex min-h-11 shrink-0 items-center font-bold text-next underline-offset-4 hover:underline";

/** D'où vient l'ordre, et ce qu'il mesure vraiment : des lecteurs de Wikipédia, pas des ventes. */
export function PopularSource({ until, className = "" }: { until?: string; className?: string }) {
  return (
    <p className={`max-w-2xl text-sm text-soft ${className}`}>
      Selon les consultations de l&apos;article de chaque série sur <a className="underline underline-offset-4" href="https://fr.wikipedia.org">Wikipédia en français</a> pendant un an{until && `, jusqu'en ${describeQcDate(until, "month")}`}. L&apos;article parle souvent aussi de l&apos;anime. Une série sans article n&apos;est pas classée.
    </p>
  );
}

function Shelf({ row }: { row: Row }) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-bold">{row.name}</h3>
        <Link className={ALL} href={`/catalogue?${row.field}=${slugify(row.name)}&tri=populaires`}>Tout voir<span className="sr-only"> : {row.name}</span></Link>
      </div>
      <Rail cards={row.cards} />
    </section>
  );
}

/** Le haut du classement. « more » : sur l'accueil, le détail de la méthode reste derrière « Tout voir ». */
export function TopRow({ best, more = false }: { best: Popular; more?: boolean }) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className={`subtitle ${more ? "sm:text-2xl" : ""}`}>Les 15 séries les plus populaires</h2>
        <Link className={ALL} href={more ? "/populaires" : "/catalogue?tri=populaires"}>Tout voir</Link>
      </div>
      {more ? <p className="mb-3 text-sm text-soft">Selon les visites sur <a className="underline underline-offset-4" href="https://fr.wikipedia.org">Wikipédia en français</a> depuis un an.</p>
        : <PopularSource until={best.until} className="mb-4 mt-1" />}
      <Rail cards={best.top} ranked />
    </section>
  );
}

export function PopularRows({ best }: { best: Popular }) {
  return (
    <>
      <TopRow best={best} />
      <section className="space-y-8">
        <div>
          <h2 className="subtitle">Populaires par type</h2>
          <p className="text-soft">En plus des 15 premières.</p>
        </div>
        {best.types.map((r) => <Shelf key={r.name} row={r} />)}
      </section>
      <section className="space-y-8">
        <h2 className="subtitle">Populaires par genre</h2>
        {best.genres.map((r) => <Shelf key={r.name} row={r} />)}
        <nav aria-label="Tous les genres" className="flex flex-wrap gap-2">
          {best.others.map((g) => <Link key={g} className="button-quiet" href={`/catalogue?genre=${slugify(g)}&tri=populaires`}>{g}</Link>)}
        </nav>
      </section>
    </>
  );
}
