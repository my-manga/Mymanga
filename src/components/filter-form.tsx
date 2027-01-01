"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import type { Facets, Filter } from "@/lib/filter";

const SEARCH = "q";

/**
 * Un vrai formulaire : sans script, le bouton fait le même travail.
 * Chaque champ a sa valeur pour clé : il suit l'adresse, sans refermer le panneau entre deux choix.
 */
export function FilterForm({ path, filter, facets, kept, count, more }: { path: string; filter: Filter; facets: Facets; kept: Record<string, string>; count: number; more?: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const query = new URLSearchParams();
    for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string" && v.trim()) query.set(k, v.trim());
    start(() => router.push(query.size ? `${path}?${query}` : path, { scroll: false }));
  };
  return (
    <form action={path} onSubmit={onSubmit} aria-busy={pending} className={`mt-5 space-y-3 ${pending ? "opacity-70" : ""}`}>
      {Object.entries(kept).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {filter.lettre && <input type="hidden" name="lettre" value={filter.lettre} />}
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={SEARCH}>Titre ou auteur</label>
        <input key={filter.q ?? ""} className="field" id={SEARCH} name={SEARCH} type="search" defaultValue={filter.q} placeholder="Titre ou auteur" />
        <button className="button shrink-0">Chercher</button>
      </div>
      <details className="group rounded-2xl bg-sheet px-5">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 font-bold [&::-webkit-details-marker]:hidden"><span>Filtres <span className="font-normal text-soft">type, genre, auteur, maison</span></span><svg aria-hidden viewBox="0 0 12 12" className="size-3.5 shrink-0 fill-none stroke-current group-open:rotate-180" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m1.5 4 4.5 4.5L10.5 4" /></svg></summary>
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 pb-4 sm:grid-cols-3">
          {facets.selects.map((s) => (
            <label key={s.field} className="block min-w-0"><span className="mb-1 block">{s.label}</span>
              <select key={filter[s.field] ?? ""} className="field bg-paper" name={s.field} defaultValue={filter[s.field] ?? ""} onChange={(e) => e.currentTarget.form!.requestSubmit()}>
                <option value="">{s.all}</option>
                {s.options.map((o) => <option key={o.value} value={o.value}>{o.name} ({o.count})</option>)}
              </select>
            </label>
          ))}
          <label className="block min-w-0"><span className="mb-1 block">Auteur</span>
            <input key={filter.auteur ?? ""} className="field bg-paper" name="auteur" list="auteurs" defaultValue={filter.auteur} autoComplete="off" placeholder="Un nom"
              onChange={(e) => { if (facets.authors.includes(e.currentTarget.value)) e.currentTarget.form!.requestSubmit(); }} />
            <datalist id="auteurs">{facets.authors.map((a) => <option key={a} value={a} />)}</datalist>
          </label>
          {more}
        </div>
        <p role="status" className="pb-5 font-bold">{count} résultat{count > 1 && "s"}</p>
      </details>
    </form>
  );
}

export function FilterSelect({ name, label, all, value, options }: { name: string; label: string; all: string; value: string; options: [string, string][] }) {
  return (
    <label className="block min-w-0"><span className="mb-1 block">{label}</span>
      <select key={value} className="field bg-paper" name={name} defaultValue={value} onChange={(e) => e.currentTarget.form!.requestSubmit()}>
        <option value="">{all}</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}
