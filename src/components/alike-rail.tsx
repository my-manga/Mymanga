import Link from "next/link";
import type { Match } from "@/lib/suggest";
import { Cover } from "./cover";

/** Les séries proches par leurs genres. Celles du même auteur ont leur propre section. */
export function AlikeRail({ works }: { works: Match[] }) {
  if (!works.length) return null;
  return (
    <section id="semblables" className="scroll-mt-20">
      <h2 className="subtitle">Dans le même esprit</h2>
      <ul className="rail mt-4">
        {works.map(({ card, shared }) => (
          <li key={card.series_id} className="w-28 shrink-0 snap-start sm:w-32">
            <Link className="group block" href={`/edition/${card.edition_id}`}>
              <Cover volume={card.volume_id} title={card.title} number={1} />
              <span className="mt-2 block truncate font-bold group-hover:underline">{card.title}</span>
              <span className="block text-sm text-soft">{shared.slice(0, 2).join(", ")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
