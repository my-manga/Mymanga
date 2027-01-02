import type { Metadata } from "next";
import Link from "next/link";
import { followEdition, requestSeries } from "@/app/actions";
import { Cover } from "@/components/cover";
import { FilterBar } from "@/components/filter-bar";
import { FilterSelect } from "@/components/filter-form";
import { Header } from "@/components/header";
import { PopularSource } from "@/components/popular";
import { loadEditions, loadPopularity } from "@/lib/cards";
import { todayInQuebec } from "@/lib/dates";
import { hrefOf, matches, readFilter } from "@/lib/filter";
import { viewer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Catalogue de mangas en français", description: "Toutes les séries et éditions françaises : nombre de tomes, couvertures et liens d'achat au Québec.", alternates: { canonical: "/catalogue" } };
const PAGE = 50;
const MAX = 1000;

type Params = Record<string, string | string[] | undefined>;
const SORTS: Record<string, string> = { populaires: "Plus populaires d'abord", longues: "Plus longues d'abord", courtes: "Plus courtes d'abord", ajouts: "Dernières ajoutées" };

export default async function CataloguePage({ searchParams }: { searchParams: Promise<Params> }) {
  const [{ supabase, userId }, params, cards] = await Promise.all([viewer(), searchParams, loadEditions()]);
  const follows = userId ? await supabase.from("follow").select("edition_id").limit(1000) : { data: [], error: null };
  if (follows.error) throw follows.error;
  const followed = new Set(follows.data!.map((f) => f.edition_id as number));
  const filter = readFilter(params), year = Number(todayInQuebec().slice(0, 4)), query = filter.q ?? "";
  const limit = Math.min(Math.max(Math.trunc(Number(params.n)) || PAGE, PAGE), MAX);
  const demande = params.demande;
  const sort = typeof params.tri === "string" && Object.hasOwn(SORTS, params.tri) ? params.tri : "";
  const mine = userId && (params.suivi === "oui" || params.suivi === "non") ? params.suivi : "";
  const pool = mine ? cards.filter((c) => followed.has(c.id) === (mine === "oui")) : cards;
  const found = pool.filter((c) => matches(c, filter, year));
  if (sort === "populaires") {
    const views = new Map((await loadPopularity()).map((p) => [p.series_id, p.views]));
    found.sort((a, b) => (views.get(b.series_id) ?? -1) - (views.get(a.series_id) ?? -1));
  } else if (sort === "ajouts") found.sort((a, b) => b.id - a.id);
  else if (sort) found.sort((a, b) => (sort === "longues" ? b.volumes - a.volumes : a.volumes - b.volumes));
  const rows = found.slice(0, limit);
  const kept = { ...(sort && { tri: sort }), ...(mine && { suivi: mine }) };
  const narrowed = Object.keys(filter).length > 0 || !!mine;

  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-3xl px-4 pb-16">
        <PageTitle tomo="catalogue">
          <h1 className="title">Catalogue</h1>
        </PageTitle>
        {/* « tri » et « suivi » sont dans le formulaire : pas besoin de les garder aussi en champs cachés. */}
        <FilterBar path="/catalogue" cards={pool} filter={filter} year={year} count={found.length} kept={kept} own={["tri", "suivi"]}>
          {userId && <FilterSelect name="suivi" label="Mes séries" all="Toutes" value={mine} options={[["oui", "Que je suis"], ["non", "Que je ne suis pas"]]} />}
          <FilterSelect name="tri" label="Ordre" all="Par titre" value={sort} options={Object.entries(SORTS)} />
        </FilterBar>
        {found.length > 0 && <p className="mt-5 text-soft">{found.length} {narrowed ? `résultat${found.length > 1 ? "s" : ""}` : "éditions au catalogue"}</p>}
        {sort === "populaires" && <PopularSource className="mt-2" />}
        {rows.length === 0 && <p className="mt-6">{query ? `Rien ne correspond à « ${query} »${Object.keys(filter).length > 1 || mine ? " avec ces filtres" : ""}. Essaie un seul mot du titre ou de l'auteur.` : narrowed ? "Aucune série avec ces filtres. Retires-en un." : "Le catalogue est vide. Lance l'import pour le remplir."}</p>}
        {query && Object.keys(filter).length === 1 && rows.length < 5 && (demande
          ? <p role="status" className="mt-4 font-bold">{demande === "limite" ? "Tu as déjà fait 50 demandes. On s'en occupe d'abord." : "C'est noté. Les séries demandées sont ajoutées en premier."}</p>
          : <form action={requestSeries} className="mt-4">
              <input type="hidden" name="title" value={query} />
              <button className="button-quiet">Demander « {query} »</button>
            </form>)}
        <ul className="rows mt-6">
          {rows.map((e) => (
            <li key={e.id} className="row">
              <Cover volume={e.covers} title={e.title} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/edition/${e.id}`}>{e.title}</Link></h2>
                <p className="text-soft">{e.publisher}{e.name !== "Simple" && `, édition ${e.name}`}, {e.volumes} tome{e.volumes > 1 && "s"}</p>
                <p className="truncate text-sm text-soft">{[e.audience, ...e.authors].filter(Boolean).join(", ")}</p>
              </div>
              {followed.has(e.id) ? <Link className="button-quiet shrink-0" href={`/edition/${e.id}`}>Mes tomes</Link> : (
                <form action={followEdition}>
                  <input type="hidden" name="edition" value={e.id} />
                  <button className="button shrink-0">Suivre<span className="sr-only"> {e.title}</span></button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {found.length > limit && limit < MAX && (
          <Link className="button-quiet mt-4" scroll={false} href={hrefOf("/catalogue", filter, { ...kept, n: limit + PAGE })}>Voir plus de séries</Link>
        )}
      </main>
    </>
  );
}
