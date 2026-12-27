import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { followEdition, requestSeries } from "@/app/actions";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { viewer } from "@/lib/supabase/server";
import { searchKey } from "@/lib/text";

export const metadata: Metadata = { title: "Catalogue de mangas en français", description: "Toutes les séries et éditions françaises : nombre de tomes, couvertures et liens d'achat au Québec.", alternates: { canonical: "/catalogue" } };
const PAGE = 50;
const MAX = 1000;

type Row = { id: number; name: string; publisher: { name: string }; series: { title: string }; volume: { count: number }[]; cover: { id: number; number: number | null }[]; follow?: { edition_id: number }[] };

export default async function CataloguePage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; n?: string | string[]; demande?: string | string[] }> }) {
  const { supabase, userId } = await viewer();
  const { q, n, demande } = await searchParams;
  const query = typeof q === "string" ? q : "";
  const limit = Math.min(Math.max(Math.trunc(Number(n)) || PAGE, PAGE), MAX);
  // searchKey ne garde que lettres, chiffres et espaces : aucun joker ILIKE ne passe.
  // Chaque mot doit être présent, pas forcément à la suite : « kaiju 8 » trouve « Kaiju n° 8 ».
  let search = supabase.from("edition")
    .select(`id, name, publisher(name), series!inner(title, search_key), volume(count), cover:volume(id, number)${userId ? ", follow(edition_id)" : ""}`)
    .order("number", { referencedTable: "cover", ascending: false, nullsFirst: false }).limit(3, { referencedTable: "cover" })
    .order("series(title)").order("id").limit(limit + 1);
  for (const word of searchKey(query).split(" ").filter(Boolean).slice(0, 8)) {
    search = search.ilike("series.search_key", `%${word}%`);
  }
  const { data, error } = await search;
  if (error) throw error;
  const rows = data as unknown as Row[];

  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-3xl px-4 pb-16">
        <h1 className="title">Catalogue</h1>
        <Form action="/catalogue" className="mt-5 flex gap-2">
          <label className="sr-only" htmlFor="q">Titre de la série</label>
          <input className="field" id="q" name="q" type="search" defaultValue={query} placeholder="Titre de la série" />
          <button className="button">Chercher</button>
        </Form>
        {rows.length === 0 && <p className="mt-6">{query ? `Aucune série ne correspond à « ${query} ». Essaie un seul mot du titre.` : "Le catalogue est vide. Lance l'import pour le remplir."}</p>}
        {query && rows.length < 5 && (demande
          ? <p role="status" className="mt-4 font-bold">{demande === "limite" ? "Tu as déjà fait 50 demandes. On s'en occupe d'abord." : "C'est noté. Les séries demandées sont ajoutées en premier."}</p>
          : <form action={requestSeries} className="mt-4">
              <input type="hidden" name="title" value={query} />
              <button className="button-quiet">Demander « {query} »</button>
            </form>)}
        <ul className="rows mt-6">
          {rows.slice(0, limit).map((e) => (
            <li key={e.id} className="row">
              <Cover volume={e.cover.map((v) => v.id)} title={e.series.title} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/edition/${e.id}`}>{e.series.title}</Link></h2>
                <p className="text-soft">{e.publisher.name}{e.name !== "Simple" && `, édition ${e.name}`}, {e.volume[0]?.count ?? 0} tome{(e.volume[0]?.count ?? 0) > 1 && "s"}</p>
              </div>
              {e.follow?.length ? <Link className="button-quiet shrink-0" href={`/edition/${e.id}`}>Mes tomes</Link> : (
                <form action={followEdition}>
                  <input type="hidden" name="edition" value={e.id} />
                  <button className="button shrink-0">Suivre<span className="sr-only"> {e.series.title}</span></button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {rows.length > limit && limit < MAX && (
          <Link className="button-quiet mt-4" scroll={false} href={{ pathname: "/catalogue", query: { ...(query && { q: query }), n: limit + PAGE } }}>Voir plus de séries</Link>
        )}
      </main>
    </>
  );
}
