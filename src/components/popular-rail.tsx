import Link from "next/link";
import type { Card } from "@/lib/suggest";
import { Cover } from "./cover";

export function Rail({ cards, ranked = false }: { cards: Card[]; ranked?: boolean }) {
  const List = ranked ? "ol" : "ul";
  return (
    <List className="rail">
      {cards.map((c, i) => (
        <li key={c.series_id} className="w-32 shrink-0 snap-start sm:w-40">
          <Link className="group block" href={`/edition/${c.edition_id}`}>
            <Cover volume={c.volume_id} title={c.title} number={1} />
            <span className="mt-2 flex items-baseline gap-2">
              {ranked && <span className="font-display text-2xl font-black leading-none text-next tabular-nums">{i + 1}</span>}
              <span className="min-w-0 truncate font-bold group-hover:underline">{c.title}</span>
            </span>
            <span className="block text-sm text-soft">{c.volumes} tome{c.volumes > 1 && "s"}</span>
          </Link>
        </li>
      ))}
    </List>
  );
}
