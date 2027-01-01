import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { followEdition, toggleNotify, toggleRead, toggleSeriesWish, toggleVolume, unfollowEdition } from "@/app/actions";
import { AuthorLinks, AuthorRail } from "@/components/author-rail";
import { Chapters, KoboLink } from "@/components/chapters";
import { Backdrop, Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { Shelf } from "@/components/shelf";
import { chaptersAhead } from "@/lib/chapters";
import { loadCards } from "@/lib/cards";
import { describeExpected, describeQcDate, todayInQuebec } from "@/lib/dates";
import { span, statusLabel } from "@/lib/series";
import { byAuthors, similar } from "@/lib/suggest";
import { viewer } from "@/lib/supabase/server";
import { KINDS, type Kind } from "@/lib/versions";
import type { VolumeQc } from "@/lib/types";
import { NextVolumeForm } from "./next-volume-form";
import { RangeForm } from "./range-form";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ vue?: string | string[] }> };
type Edition = { id: number; name: string; status: string; publisher: { name: string }; series: { id: number; title: string; audience: string | null; genres: string[]; origin: string | null; started: number | null; ended: number | null }; follow?: { notify: boolean }[] };

/** Partagée entre la page et ses métadonnées : une seule requête. */
const loadEdition = cache(async (id: string) => {
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { supabase, userId } = await viewer();
  const { data, error } = await supabase.from("edition").select(`id, name, status, publisher(name), series(id, title, audience, genres, origin, started, ended)${userId ? ", follow(notify)" : ""}`).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  return { supabase, userId, e: data as unknown as Edition };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { e } = await loadEdition(id);
  const title = `${e.series.title}${e.name === "Simple" ? "" : `, édition ${e.name}`}`;
  return { title, description: `Tous les tomes de ${title} (${e.publisher.name}) : couvertures, dates et liens d'achat au Québec.`, alternates: { canonical: `/edition/${id}` } };
}

export default async function EditionPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { supabase, userId, e } = await loadEdition(id);
  const { vue } = await searchParams;
  const view = !userId ? "fiches" : vue === "lecture" || vue === "fiches" ? vue : "tomes";
  const reading = view === "lecture";
  const [volumes, dates, story, expected, versions] = await Promise.all([
    supabase.from("volume").select(`id, number, label${userId ? ", copy(id, variant(id, name, kind)), reading(read_on), wish(volume_id), book_order(id)" : ""}`).eq("edition_id", id).order("number"),
    supabase.from("volume_qc").select("volume_id, qc_date, qc_date_status, upcoming").eq("edition_id", id),
    supabase.from("edition_story").select("summary, from_publisher, first_year, last_year").eq("edition_id", id).maybeSingle(),
    // Réservée aux comptes : un visiteur ne voit que les vraies dates.
    userId ? supabase.from("expected_next").select("number, expected_on").eq("edition_id", id).maybeSingle() : null,
    supabase.from("variant").select("id, name, volume!inner(id, number, label)").eq("volume.edition_id", id).order("id"),
  ]);
  const error = volumes.error ?? dates.error ?? story.error ?? expected?.error ?? versions.error;
  if (error) throw error;
  const qc = new Map((dates.data as VolumeQc[]).map((d) => [d.volume_id, d]));
  const rows = volumes.data as unknown as { id: number; number: number | null; label: string | null; copy?: { id: number; variant: { id: number; name: string; kind: Kind } | null }[]; reading?: object[]; wish?: object[]; book_order?: object[] }[];
  const list = rows.map((v) => ({
    id: v.id, number: v.number, name: v.label ?? `Tome ${v.number}`, short: v.number ?? "HS",
    owned: !!v.copy?.length, special: v.copy?.find((c) => c.variant)?.variant, onlySpecial: !!v.copy?.length && v.copy.every((c) => c.variant), read: !!v.reading?.length, wished: !!v.wish?.length, ordered: !v.copy?.length && !!v.book_order?.length, qc: qc.get(v.id),
  }));
  const about = story.data as { summary: string | null; from_publisher: boolean; first_year: number | null; last_year: number | null } | null;
  const status = statusLabel(e.status, about?.last_year ?? null, e.series.ended, Number(todayInQuebec().slice(0, 4)), list.length);
  const facts = ([
    ["Type", e.series.audience],
    ["Genres", e.series.genres.join(", ")],
    ["Parution", status],
    [`Parution ${e.series.origin === "Corée du Sud" ? "en Corée du Sud" : "au Japon"}`, e.series.origin !== "France" ? span(e.series.started, e.series.ended, !e.series.ended) : null],
    ["En français", span(about?.first_year ?? null, about?.last_year ?? null, status === "En cours")],
  ] as [string, string | null][]).filter(([, value]) => value);
  const cards = await loadCards().catch(() => []); // un extra : la fiche s'affiche sans
  const works = byAuthors(cards, e.series.id);
  const authors = cards.find((c) => c.series_id === e.series.id)?.authors ?? [];
  const alike = similar(cards, e.series.id, 18).filter((m) => !m.author).slice(0, 6); // ceux du même auteur ont leur section
  const specials = list.filter((v) => v.special).length;
  const variants = (versions.data as unknown as { id: number; name: string; volume: { id: number; number: number | null; label: string | null } }[]).toSorted((a, b) => (a.volume.number ?? 1e6) - (b.volume.number ?? 1e6));
  const wanted = list.filter((v) => !v.owned && !v.ordered && !v.qc?.upcoming);
  const wished = wanted.length > 0 && wanted.every((v) => v.wished);
  const next = Math.floor(Math.max(0, ...rows.map((v) => Number(v.number)))) + 1;
  const ahead = chaptersAhead(e.series.title, e.name, next - 1);
  const numbered = list.filter((v) => v.number !== null);
  const mine = numbered.filter((v) => v.owned);
  const front = (mine.length ? mine : numbered.length ? numbered : list).slice(-3).reverse();
  const coming = list.filter((v) => !v.owned && v.qc?.upcoming);
  // Une vraie date, ou un tome plus loin au catalogue, rend l'estimation inutile. Le tome attendu peut déjà y être, ajouté sans date.
  const guess = expected?.data && expected.data.number >= next - 1 && !list.some((v) => v.qc?.upcoming) ? expected.data : null;

  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-6xl space-y-8 px-4 pb-16">
        <div className="flex items-end gap-5 sm:gap-8">
          <Backdrop volume={front.map((v) => v.id)} />
          <Cover className="w-32 shrink-0 sm:w-48" volume={front.map((v) => v.id)} title={e.series.title} number={front[0]?.number} large eager />
          <div className="min-w-0 flex-1">
            <h1 className="title leading-tight">{e.series.title}</h1>
            <p className="mt-1 text-soft">{e.publisher.name}{e.name !== "Simple" && `, édition ${e.name}`}</p>
            {authors.length > 0 && <p className="mt-1"><AuthorLinks names={authors} /></p>}
            {!userId ? <p className="mt-3 sm:text-lg">{list.length} tome{list.length > 1 && "s"} en français au catalogue.</p> : <><p className="mt-3 mb-3 sm:text-lg">Tu as {list.filter((v) => v.owned).length} des {list.length} tomes au catalogue{specials > 0 && `, dont ${specials} en version spéciale`}{list.some((v) => v.ordered) && `, plus ${list.filter((v) => v.ordered).length} en commande`}{list.some((v) => v.read) && ` et tu en as lu ${list.filter((v) => v.read).length}`}.</p>
            <Shelf numbers={numbered.map((v) => v.number!)} owned={numbered.filter((v) => v.owned).map((v) => v.number!)} upcoming={numbered.filter((v) => v.qc?.upcoming || v.ordered).map((v) => v.number!)} /></>}
          </div>
        </div>
        <section aria-label="La série" className="max-w-prose space-y-4">
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            {facts.map(([term, value]) => <div key={term}><dt className="text-sm text-soft">{term}</dt><dd className="font-bold">{value}</dd></div>)}
          </dl>
          {about?.summary && <div>
            {about.summary.length <= 260 ? <p className="leading-relaxed">{about.summary}</p> : (
              // Replié : la grille des tomes, l'usage quotidien, reste à portée de pouce.
              <details className="group">
                <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <span className="line-clamp-4 leading-relaxed group-open:line-clamp-none">{about.summary}</span>
                  <span className="inline-flex min-h-11 items-center font-bold underline underline-offset-4 group-open:hidden">Lire la suite</span>
                </summary>
              </details>
            )}
            {about.from_publisher && <p className="mt-2 text-sm text-soft">Résumé du premier tome par l&apos;éditeur, transmis par la Bibliothèque nationale de France.</p>}
          </div>}
        </section>
        {userId && <nav aria-label="Que veux-tu faire?" className="grid max-w-md grid-cols-3 rounded-full bg-sheet p-1">
          {([["Mes tomes", "tomes"], ["Ma lecture", "lecture"], ["Fiches", "fiches"]] as const).map(([name, key]) => (
            <Link key={key} scroll={false} href={`/edition/${e.id}${key === "tomes" ? "" : `?vue=${key}`}`} aria-current={view === key ? "page" : undefined}
              className="flex min-h-11 items-center justify-center rounded-full font-bold text-soft hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper">{name}</Link>
          ))}
        </nav>}
        {(!e.follow?.length || (userId && wanted.length > 0)) && <div className="flex flex-wrap gap-2">
          {!e.follow?.length && (
            <form action={followEdition}>
              <input type="hidden" name="edition" value={e.id} />
              <button className="button">Suivre cette série</button>
            </form>
          )}
          {userId && wanted.length > 0 && (
            <form action={toggleSeriesWish}>
              <input type="hidden" name="edition" value={e.id} />
              <input type="hidden" name="wished" value={wished ? "1" : "0"} />
              <button className="button-quiet">{wished ? "Retirer de mes envies" : mine.length ? "Ajouter ce qui manque à mes envies" : "Ajouter la série à mes envies"}</button>
            </form>
          )}
        </div>}
        {coming.length > 0 && (
          <section className="rounded-2xl bg-next px-5 py-4 text-paper">
            <h2 className="font-bold">À venir au Québec</h2>
            <ul>{coming.map((v) => <li key={v.id}><Link className="underline underline-offset-4" href={`/tome/${v.id}`}>{v.name}</Link> : {describeQcDate(v.qc!.qc_date, v.qc!.qc_date_status)}</li>)}</ul>
          </section>
        )}
        {guess && (
          <section className="rounded-2xl bg-sheet px-5 py-4">
            <h2 className="font-bold">Tome {guess.number}</h2>
            <p>Au Québec {describeExpected(guess.expected_on)}, d&apos;après le rythme des derniers tomes.</p>
          </section>
        )}
        {list.length > 0 && view !== "fiches" && <RangeForm key={String(reading)} edition={e.id} reading={reading} />}
        <section>
          <h2 className="subtitle">{view === "fiches" ? userId ? "Ouvre un tome pour l'acheter, le prêter ou noter sa date" : "Tous les tomes" : reading ? "Touche un tome quand tu l'as lu" : "Touche un tome pour l'ajouter ou le retirer"}</h2>
          {view === "tomes" && list.some((v) => v.ordered) && <p className="mt-1">Un tome commandé? Touche-le quand tu le reçois. Ta note est dans <Link className="underline underline-offset-4" href="/commandes">Commandés</Link>.</p>}
          <ul className="mt-4 grid grid-cols-4 gap-x-3 gap-y-4 min-[480px]:grid-cols-5 md:grid-cols-8 lg:grid-cols-10">
            {list.map((v) => {
              const face = (
                <>
                  <span className="relative block">
                    <Cover className={!userId || v.owned || (reading && v.read) ? "" : "ghost"} volume={v.id} version={v.onlySpecial ? v.special!.id : null} title={e.series.title} number={v.short} />
                    {v.ordered && <span className="absolute inset-x-0 bottom-2 truncate bg-next px-1 text-center text-xs font-bold text-paper">commandé</span>}
                    {v.special && <span className="absolute inset-x-0 bottom-2 truncate bg-obi px-1 text-center text-xs font-bold text-paper">{KINDS[v.special.kind].short}</span>}
                  </span>
                  <span className="mt-1.5 flex items-center justify-center gap-1.5 text-sm font-bold tabular-nums">
                    {v.short}
                    {(reading ? v.read : v.owned) && <svg aria-hidden viewBox="0 0 12 12" className={`size-4 rounded-full stroke-paper p-0.5 ${reading ? "bg-obi" : "bg-next"}`}><path d="m2.5 6.3 2.3 2.3 4.7-5" fill="none" strokeWidth="2" /></svg>}
                    {!v.owned && !v.ordered && v.qc?.upcoming && <span className="rounded-full bg-next px-1.5 text-xs text-paper">à venir</span>}
                  </span>
                </>
              );
              return (
                <li key={v.id}>
                  {view === "fiches" ? <Link className="block" aria-label={`${v.name}${v.special ? `, ${v.special.name}` : ""}${v.ordered ? ", commandé" : ""}`} href={`/tome/${v.id}`}>{face}</Link> : (
                    <form action={reading ? toggleRead : toggleVolume}>
                      <input type="hidden" name="edition" value={e.id} />
                      <input type="hidden" name="volume" value={v.id} />
                      <input type="hidden" name="owned" value={v.owned ? "1" : "0"} />
                      <input type="hidden" name="read" value={v.read ? "1" : "0"} />
                      <button aria-pressed={reading ? v.read : v.owned} aria-label={`${v.name}${v.special ? `, ${v.special.name}` : ""}${v.ordered ? ", commandé" : ""}${reading ? ", lu" : ""}`} className="block w-full cursor-pointer">{face}</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <Chapters groups={ahead}>
          <p className="max-w-prose">Ceux des tomes parus sont sur la fiche de chaque tome.</p>
          <KoboLink query={`${ahead[0]?.kobo} Chapitre`}>Voir tous les chapitres sur Kobo</KoboLink>
        </Chapters>
        {variants.length > 0 && (
          <section>
            <h2 className="subtitle">Collectors et jaquettes alternatives</h2>
            <ul className="rail mt-4 pt-1">
              {variants.map((x) => {
                const tome = x.volume.label ?? `Tome ${x.volume.number}`;
                return (
                  <li key={x.id} className="w-28 shrink-0 snap-start sm:w-32">
                    <Link className="block" href={`/tome/${x.volume.id}#versions`}>
                      <Cover version={x.id} title={e.series.title} number={x.volume.number} />
                      <span className="mt-1.5 block font-bold">{tome}</span>
                      <span className="block text-sm break-words text-soft">{x.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {view === "tomes" && list.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-bold">Le tome {next} est sorti ou annoncé?</h2>
            <p>Le catalogue a parfois du retard. Ajoute-le pour tout le monde, puis note sa date si tu la connais.</p>
            <NextVolumeForm edition={e.id} number={next} />
          </section>
        )}
        <AuthorRail works={works} authors={authors} />
        {alike.length > 0 && (
          <section>
            <h2 className="subtitle">Dans le même esprit</h2>
            <ul className="rail">
              {alike.map(({ card, shared }) => (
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
        )}
        {!!e.follow?.length && (
          <form action={toggleNotify}>
            <input type="hidden" name="edition" value={e.id} />
            <input type="hidden" name="notify" value={e.follow[0]!.notify ? "1" : "0"} />
            <button className="button-quiet">{e.follow[0]!.notify ? "Couper les alertes" : "Remettre les alertes"}</button>
          </form>
        )}
        {!!e.follow?.length && !list.some((v) => v.owned) && (
          <form action={unfollowEdition}>
            <input type="hidden" name="edition" value={e.id} />
            <button className="button-quiet">Ne plus suivre cette série</button>
          </form>
        )}
      </main>
    </>
  );
}
