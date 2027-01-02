import type { Metadata } from "next";
import Link from "next/link";
import { followEdition, hideSuggestion, restoreSuggestions } from "@/app/actions";
import { Buy, Disclosure } from "@/components/buy";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { loadCards } from "@/lib/cards";
import { reasonOf, suggest, type Taste } from "@/lib/suggest";
import { requireUser } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Suggestions" };

export default async function SuggestionsPage() {
  const { supabase } = await requireUser();
  const [cards, shelf, ratings, hidden] = await Promise.all([
    loadCards(),
    supabase.from("my_shelf").select("edition_id, owned"),
    supabase.from("rating").select("stars, volume(edition_id)"),
    supabase.from("suggestion_hidden").select("series_id"),
  ]);
  const error = shelf.error ?? ratings.error ?? hidden.error;
  if (error) throw error;
  const stars = Map.groupBy(ratings.data as unknown as { stars: number; volume: { edition_id: number } }[], (r) => r.volume.edition_id);
  const tastes: Taste[] = (shelf.data as { edition_id: number; owned: number[] }[]).map((s) => {
    const given = stars.get(s.edition_id);
    return { edition_id: s.edition_id, owned: s.owned.length, stars: given ? given.reduce((n, r) => n + r.stars, 0) / given.length : null };
  });
  const list = suggest(cards, tastes, hidden.data!.map((h) => h.series_id));
  const stories = list.length ? await supabase.from("edition_story").select("edition_id, summary").in("edition_id", list.map((s) => s.card.edition_id)) : null;
  if (stories?.error) throw stories.error;
  const story = new Map(stories?.data.map((s) => [s.edition_id, s.summary as string | null]));
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        <div>
          <PageTitle tomo="suggestions">
            <h1 className="title">Suggestions</h1>
            <p className="mt-2 text-lg">{list.length ? "Des séries à découvrir, choisies d'après celles que tu as. Tes étoiles comptent : note tes tomes pour de meilleures suggestions." : tastes.length ? "Rien à suggérer pour l'instant. Suis d'autres séries ou note tes tomes, et reviens voir." : "Ajoute quelques séries à ta collection et on t'en suggérera d'autres dans le même esprit."}</p>
          </PageTitle>
          {!tastes.length && <Link className="button mt-4" href="/catalogue">Ouvrir le catalogue</Link>}
          {list.length > 0 && <Disclosure />}
        </div>
        <ul className="rows">
          {list.map((s) => {
            const { card } = s;
            return (
              <li key={card.series_id} className="row">
                <Cover volume={card.volume_id} title={card.title} number={1} />
                <div className="min-w-0">
                  <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/edition/${card.edition_id}`}>{card.title}</Link></h2>
                  <p className="font-bold text-next">{reasonOf(s)}</p>
                  <p className="text-soft">{[card.audience, card.volumes === 1 ? "un tome" : `${card.volumes} tomes`].filter(Boolean).join(", ")}</p>
                  {story.get(card.edition_id) && <p className="mt-1 line-clamp-3">{story.get(card.edition_id)}</p>}
                  {card.isbn13 && <Buy isbn={card.isbn13} />}
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <form action={followEdition}><input type="hidden" name="edition" value={card.edition_id} /><button className="button-quiet" aria-label={`Suivre ${card.title}`}>Suivre</button></form>
                    <form action={hideSuggestion}><input type="hidden" name="series" value={card.series_id} /><button className="inline-flex min-h-11 cursor-pointer items-center text-soft underline underline-offset-4 hover:text-ink" aria-label={`Ne plus suggérer ${card.title}`}>Pas pour moi</button></form>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {hidden.data!.length > 0 && <form action={restoreSuggestions}><button className="button-quiet">Remettre les séries écartées ({hidden.data!.length})</button></form>}
      </main>
    </>
  );
}
