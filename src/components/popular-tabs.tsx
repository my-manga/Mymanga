"use client";

import Link from "next/link";
import { useState } from "react";
import type { Row } from "@/lib/popular";
import { slugify } from "@/lib/text";
import { Rail } from "./popular-rail";

/** Une seule rangée, et des boutons pour en changer : six rangées empilées noyaient l'accueil. */
export function PopularTabs({ rows }: { rows: Row[] }) {
  const [name, setName] = useState(rows[0]!.name);
  const row = rows.find((r) => r.name === name)!;
  return (
    <section aria-labelledby="par-gout">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="par-gout" className="subtitle sm:text-2xl">Selon tes goûts</h2>
        <Link className="more" href={`/catalogue?${row.field}=${slugify(row.name)}&tri=populaires`}>Tout voir<span className="sr-only"> : {row.name}</span></Link>
      </div>
      <p className="text-sm text-soft">Les plus populaires, en plus des 15 premières.</p>
      <div role="group" aria-label="Type ou genre" className="rail mb-1 mt-3 gap-2 sm:mx-0 sm:flex-wrap sm:px-0">
        {rows.map((r) => (
          <button key={r.name} type="button" aria-pressed={r.name === name} onClick={() => setName(r.name)}
            className="min-h-11 shrink-0 cursor-pointer rounded-xl border-2 border-line px-4 font-bold hover:border-soft aria-pressed:border-next aria-pressed:bg-next aria-pressed:text-paper">{r.name}</button>
        ))}
      </div>
      {/* La clé ramène la rangée au début quand on change de bouton. */}
      <Rail key={name} cards={row.cards} />
    </section>
  );
}
