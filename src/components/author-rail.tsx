import Link from "next/link";
import type { Match } from "@/lib/suggest";
import { Cover } from "./cover";

const MAX = 12;

/** Un auteur mène à toutes ses séries. */
export const AuthorLinks = ({ names }: { names: string[] }) => names.map((a, i) => (
  <span key={a}>{i > 0 && ", "}<Link className="underline-offset-4 hover:underline" href={`/catalogue?${new URLSearchParams({ auteur: a })}`}>{a}</Link></span>
));

export function AuthorRail({ works, authors }: { works: Match[]; authors: string[] }) {
  if (!works.length) return null;
  const names = [...new Set(works.map((w) => w.author!))];
  return (
    <section>
      <h2 className="subtitle">{authors.length > 1 ? "Par les mêmes auteurs" : "Par le même auteur"}</h2>
      <ul className="rail mt-4">
        {works.slice(0, MAX).map(({ card, author }) => (
          <li key={card.series_id} className="w-28 shrink-0 snap-start sm:w-32">
            <Link className="group block" href={`/edition/${card.edition_id}`}>
              <Cover volume={card.volume_id} title={card.title} number={1} />
              <span className="mt-2 block truncate font-bold group-hover:underline">{card.title}</span>
              <span className="block truncate text-sm text-soft">{authors.length > 1 ? author : `${card.volumes} tome${card.volumes > 1 ? "s" : ""}`}</span>
            </Link>
          </li>
        ))}
      </ul>
      {works.length > MAX && <p className="mt-1">Toutes ses séries : <AuthorLinks names={names} /></p>}
    </section>
  );
}
