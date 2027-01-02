import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { followEdition, giveBack, rateVolume, toggleRead, toggleVolume, toggleWish } from "@/app/actions";
import { Buy, BuyByTitle, Disclosure, PRICE_SOURCES } from "@/components/buy";
import { AlikeRail } from "@/components/alike-rail";
import { AuthorLinks, AuthorRail } from "@/components/author-rail";
import { Chapters, KoboLink } from "@/components/chapters";
import { Backdrop, Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { Offer } from "@/components/offer";
import { OrderButton, OrderCard, type Order } from "@/components/order";
import { Shelf } from "@/components/shelf";
import { authorsOf } from "@/lib/authors";
import { loadCards } from "@/lib/cards";
import { chaptersOf } from "@/lib/chapters";
import { byAuthors, inSameSpirit } from "@/lib/suggest";
import { HOSTED_COVERS } from "@/lib/hosted-covers";
import { describeQcDate, formatDay, frenchRelease, todayInQuebec } from "@/lib/dates";
import { viewer } from "@/lib/supabase/server";
import type { VolumeQc } from "@/lib/types";
import { lacking, neighbours, standing } from "@/lib/volume";
import { listNames, STANDARD, type Version } from "@/lib/versions";
import { DateForm } from "./date-form";
import { IsbnForm } from "./isbn-form";
import { LendForm } from "./lend-form";
import { Versions } from "./versions";
import { Tomo } from "@/components/tomo";

type Isbn = { isbn13: string; published_year: number | null; french_on: string | null; french_precision: "day" | "month" | null; pages: number | null; height_cm: number | null; authors: string[] | null; min_age: number | null; summary: string | null; cover_hash: string | null; cover_id: number | null; added_on: string; detailed_at: string | null; cover_tried_at: string | null };
type Volume = {
  id: number; number: number | null; label: string | null; volume_isbn: Isbn[];
  variant: (Version & { variant_wish?: object[] })[];
  copy?: { id: number; variant_id: number | null; lent_to: string | null; lent_on: string | null; created_at: string }[]; reading?: { read_on: string | null }[]; rating?: { stars: number }[]; wish?: object[]; book_order?: (Order & { variant_id: number | null })[];
  edition: { id: number; name: string; status: string; publisher: { name: string }; series: { id: number; title: string }; follow?: object[] };
  offer: { price_cents: number | null; url: string; checked_at: string; retailer: { name: string } }[];
};
type Sibling = { id: number; number: number | null; label: string | null; copy?: object[]; book_order?: object[]; volume_isbn: { published_year: number | null }[] };

const PRIVATE = ", copy(id, variant_id, lent_to, lent_on, created_at), reading(read_on), rating(stars), wish(volume_id), book_order(id, variant_id, ordered_on, note, noted_on)";
const nameOf = (v: { number: number | null; label: string | null }) => v.label ?? `Tome ${v.number}`;
const dayOf = (at: string) => formatDay(todayInQuebec(new Date(at)));

type Props = { params: Promise<{ id: string }> };

/** Partagée entre la page et ses métadonnées : une seule requête. */
const loadVolume = cache(async (id: string) => {
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { supabase, userId } = await viewer();
  const { data, error } = await supabase.from("volume").select(`id, number, label${userId ? PRIVATE : ""}, variant(id, name, kind, isbn13, contents, published_year, list_price_eur, proposed_by, qc_date, qc_precision, qc_price_cents, qc_from, qc_checked_at${userId ? ", variant_wish(created_at)" : ""}), volume_isbn(isbn13, published_year, french_on, french_precision, pages, height_cm, authors, min_age, summary, cover_hash, cover_id, added_on, detailed_at, cover_tried_at), edition(id, name, status, publisher(name), series(id, title)${userId ? ", follow(edition_id)" : ""}), offer(price_cents, url, checked_at, retailer(name))`).eq("id", id).order("published_year", { referencedTable: "variant" }).order("id", { referencedTable: "variant" }).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  return { supabase, userId, v: data as unknown as Volume };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { v } = await loadVolume(id);
  const title = `${v.edition.series.title}, ${v.label ?? `tome ${v.number}`}`;
  return {
    title, description: `${title}, ${v.edition.publisher.name}${v.edition.name === "Simple" ? "" : `, édition ${v.edition.name}`} : couverture, ISBN, date de sortie et liens d'achat au Québec.`,
    alternates: { canonical: `/tome/${id}` },
  };
}

export default async function VolumePage({ params }: Props) {
  const { id } = await params;
  const { supabase, userId, v } = await loadVolume(id);
  const [qc, best, all, ahead, cards] = await Promise.all([
    supabase.from("volume_qc").select("volume_id, qc_date, qc_date_status, upcoming").eq("volume_id", id).maybeSingle(),
    supabase.from("best_isbn").select("isbn13").eq("volume_id", id).maybeSingle(),
    supabase.from("volume").select(`id, number, label${userId ? ", copy(id), book_order(id)" : ""}, volume_isbn(published_year)`).eq("edition_id", v.edition.id).order("number").order("id"),
    supabase.from("volume_qc").select("volume_id").eq("edition_id", v.edition.id).eq("upcoming", true),
    loadCards().catch(() => []), // un extra : la fiche s'affiche sans
  ]);
  const error = qc.error ?? best.error ?? all.error ?? ahead.error;
  if (error) throw error;
  if (!qc.data) notFound();
  const { edition } = v;
  const mayAddIsbn = userId && !v.volume_isbn.length ? !!(await supabase.rpc("can_add_isbn", { volume: v.id })).data : false;
  const copies = (v.copy ?? []).toSorted((a, b) => a.id - b.id);
  const versionOf = (id: number | null) => v.variant.find((x) => x.id === id);
  const nameOfCopy = (c: { variant_id: number | null }) => versionOf(c.variant_id)?.name ?? STANDARD;
  const special = copies.some((c) => c.variant_id);
  /** Sa propre couverture quand on n'a que le collector. */
  const shown = special && copies.every((c) => c.variant_id) ? copies[0]!.variant_id : null;
  const date = qc.data as VolumeQc;
  const owned = copies.length > 0;
  const orders = (v.book_order ?? []).toSorted((a, b) => a.id - b.id);
  const waiting = !owned && orders.length > 0;
  const title = `${v.edition.series.title}, ${v.label ?? `tome ${v.number}`}`;
  const read = v.reading?.[0];
  const stars = v.rating?.[0]?.stars ?? 0;
  const isbn = best.data?.isbn13 as string | undefined;
  const others = v.volume_isbn.filter((i) => i.isbn13 !== isbn && !v.variant.some((x) => x.isbn13 === i.isbn13));
  const book = [...v.volume_isbn.filter((i) => i.isbn13 === isbn), ...others];
  const fact = <K extends keyof Isbn>(key: K) => book.find((i) => i[key] !== null)?.[key] ?? null;
  // Ces deux marchands ont leurs propres boutons : ici, seulement les prix relevés ailleurs.
  const priceFrom = (name: string) => v.offer.find((o) => o.retailer.name === name && o.price_cents && Date.parse(todayInQuebec()) - Date.parse(o.checked_at) < 60 * 86_400_000);
  const local = PRICE_SOURCES.map(priceFrom).find(Boolean);
  const offers = v.offer.filter((o) => !/^amazon/i.test(o.retailer.name) && !PRICE_SOURCES.includes(o.retailer.name)).toSorted((a, b) => (a.price_cents ?? Infinity) - (b.price_cents ?? Infinity));

  const soon = new Set(ahead.data!.map((x) => x.volume_id));
  const series = (all.data as unknown as Sibling[]).map((s) => ({ ...s, owned: !!s.copy?.length, upcoming: soon.has(s.id), ordered: !!s.book_order?.length }));
  const { previous, next, ribbon } = neighbours(series, v.id);
  const numbered = series.filter((s) => s.number !== null);
  const mine = series.filter((s) => s.owned).length;
  const missing = lacking(series).length;
  const lastYear = Math.max(0, ...series.flatMap((s) => s.volume_isbn.map((i) => i.published_year ?? 0)));
  const count = `${series.length} tome${series.length > 1 ? "s" : ""}`;

  const chapters = chaptersOf(edition.series.title, edition.name, v.number === null ? null : Number(v.number));

  const summary = fact("summary") as string | null;
  // La BnF demande la date à laquelle ses données, puis ses images, ont été récupérées.
  const source = book[0];
  const read_at = source && (source.detailed_at ? dayOf(source.detailed_at) : formatDay(source.added_on));
  const seen_at = source && (source.cover_tried_at ? dayOf(source.cover_tried_at) : formatDay(source.added_on));
  const fromBnf = source && !HOSTED_COVERS.has(source.isbn13) && !source.cover_hash && !source.cover_id;
  const wished = !!v.wish?.length;
  const authors = authorsOf(edition.series.title, fact("authors") as string[] | null);
  const inFrance = frenchRelease(v.volume_isbn.filter((i) => !v.variant.some((x) => x.isbn13 === i.isbn13)));
  const inQuebec = date.qc_date_status === "unknown" ? null : describeQcDate(date.qc_date, date.qc_date_status);
  const facts = ([
    ["Auteurs", authors.join(", ")],
    ["Éditeur", edition.publisher.name],
    ["Édition", edition.name !== "Simple" && edition.name],
    ["Pages", fact("pages")],
    ["Format", fact("height_cm") && `${fact("height_cm")} cm de haut`],
    ["Âge conseillé", fact("min_age") && `${fact("min_age")} ans et plus`],
    ["ISBN", isbn],
  ] as [string, string | number | false | null | undefined][]).filter(([, value]) => value);
  const step = "flex min-h-11 items-center gap-2 rounded-xl bg-sheet px-4 font-bold hover:bg-line";

  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-5xl gap-10 px-4 pb-16 md:grid md:grid-cols-[18rem_1fr]">
        <Backdrop volume={v.id} />
        <div>
          <Cover className="mx-auto w-52 md:w-full" volume={v.id} version={shown} title={edition.series.title} number={v.number} large eager />
          <nav aria-label="Tomes voisins" className="mx-auto mt-4 flex max-w-sm justify-between gap-2">
            {previous ? <Link rel="prev" className={step} href={`/tome/${previous.id}`}><Chevron back />{nameOf(previous)}</Link> : <span />}
            {next && <Link rel="next" className={step} href={`/tome/${next.id}`}>{nameOf(next)}<Chevron /></Link>}
          </nav>
        </div>
        <div className="mt-6 min-w-0 space-y-9 md:mt-0">
          <div>
            <h1 className="title leading-tight">{edition.series.title}, {v.label ?? `tome ${v.number}`}</h1>
            <p className="mt-1 text-lg text-soft">{authors.length ? <AuthorLinks names={authors} /> : edition.publisher.name}</p>
            <div className="mt-4 flex items-end justify-between gap-4">
              <dl className="flex flex-wrap gap-x-10 gap-y-3">
                <div><dt className="text-sm text-soft">Sortie en France</dt><dd className={inFrance ? "font-bold" : "text-soft"}>{inFrance ?? "Date inconnue"}</dd></div>
                <div><dt className="text-sm text-soft">Sortie au Québec</dt><dd className={inQuebec ? "font-bold" : "text-soft"}>{inQuebec ?? "Date inconnue"}{!inQuebec && userId && <>. <a className="underline underline-offset-4" href="#date-quebec">Ajoute-la</a></>}</dd></div>
              </dl>
              <Tomo page="tome" />
            </div>
          </div>

          <section aria-label="Ta collection" className={`rounded-2xl p-5 ${owned ? "bg-ink text-paper" : "bg-sheet"}`}>
            <p className="subtitle text-2xl">{standing({ volume: v, series, visitor: !userId, upcoming: date.upcoming, ordered: waiting })}</p>
            {owned && <p className="mt-1">Ajouté le {dayOf(copies[0]!.created_at)}. {read ? `Lu${read.read_on ? `, noté le ${formatDay(read.read_on)}` : ""}.` : "Pas encore lu."}</p>}
            {(special || copies.length > 1) && <p className="mt-1">{copies.length > 1 ? "Tes exemplaires" : "Ton exemplaire"} : {listNames(copies.map(nameOfCopy))}.</p>}
            {!owned && read && <p className="mt-1">Tu l&apos;as déjà lu.</p>}
            {orders.length > 0 && <div className="mt-3 space-y-5">{orders.map((o) => <OrderCard key={o.id} order={o} volume={v.id} edition={edition.id} name={o.variant_id ? versionOf(o.variant_id)?.name : null} label={title} ask />)}</div>}
            <div className="mt-4 flex flex-wrap gap-2">
              {waiting ? null : special || copies.length > 1 ? <a className="button-quiet text-ink" href="#versions">Changer ou retirer</a> : <form action={toggleVolume}>
                <input type="hidden" name="edition" value={edition.id} />
                <input type="hidden" name="volume" value={v.id} />
                <input type="hidden" name="owned" value={owned ? "1" : "0"} />
                <button className={owned ? "button-quiet text-ink" : "button"}>{owned ? "Retirer de ma collection" : "Ajouter à ma collection"}</button>
              </form>}
              {userId && <form action={toggleRead}>
                <input type="hidden" name="edition" value={edition.id} />
                <input type="hidden" name="volume" value={v.id} />
                <input type="hidden" name="read" value={read ? "1" : "0"} />
                <button className={`button-quiet ${owned ? "text-ink" : "bg-paper"}`}>{read ? "Marquer comme non lu" : "Je l'ai lu"}</button>
              </form>}
              {userId && !owned && !waiting && <OrderButton className="button-quiet bg-paper" volume={v.id} edition={edition.id} label={title} />}
              {userId && !owned && !waiting && <form action={toggleWish}>
                <input type="hidden" name="edition" value={edition.id} />
                <input type="hidden" name="volume" value={v.id} />
                <input type="hidden" name="wished" value={wished ? "1" : "0"} />
                <button className="button-quiet bg-paper">{wished ? "Retirer de mes envies" : "Ajouter à mes envies"}</button>
              </form>}
              {userId && !edition.follow?.length && <form action={followEdition}>
                <input type="hidden" name="edition" value={edition.id} />
                <button className="button-quiet bg-paper">Suivre la série</button>
              </form>}
            </div>
            {userId && (owned || read) && (
              <form action={rateVolume} className="mt-4 flex flex-wrap items-center gap-x-3">
                <input type="hidden" name="volume" value={v.id} />
                <span id="note">Ta note</span>
                <span role="group" aria-labelledby="note" className="flex">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} name="stars" value={n === stars ? 0 : n} aria-pressed={n === stars} aria-label={`${n} sur 5`} className="grid size-11 cursor-pointer place-items-center">
                      <svg aria-hidden viewBox="0 0 24 24" className={`size-7 stroke-current ${n <= stars ? "fill-current" : "fill-none"}`} strokeWidth="1.6" strokeLinejoin="round"><path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.3L12 17.4l-5.6 3 1.1-6.3L3 9.7l6.2-.9z" /></svg>
                    </button>
                  ))}
                </span>
              </form>
            )}
          </section>

          {summary && <section>
            <h2 className="subtitle">Résumé</h2>
            <p className="mt-2 max-w-prose leading-relaxed">{summary}</p>
            <p className="mt-2 text-sm text-soft">Résumé de l&apos;éditeur, transmis par la Bibliothèque nationale de France.</p>
          </section>}

          <section>
            <h2 className="subtitle">Acheter</h2>
            {waiting && <p className="mt-1 font-bold">Attention, tu as déjà commandé ce tome.</p>}
            {isbn ? (
              <div className="mt-2 space-y-2">
                <Buy isbn={isbn} primary={!owned && !waiting} cents={local?.price_cents} from={local?.retailer.name} />
                <p>Sur leslibraires.ca, tu choisis ta librairie indépendante.</p>
                {others.length > 0 && (
                  <ul className="space-y-2">{others.map((i) => (
                    <li key={i.isbn13}>
                      <p>Autre tirage{i.published_year ? `, ${i.published_year}` : ""} ({i.isbn13})</p>
                      <Buy isbn={i.isbn13} />
                    </li>
                  ))}</ul>
                )}
                <Disclosure />
              </div>
            ) : (
              <div className="mt-1">
                <p>On n&apos;a pas encore l&apos;ISBN de ce tome. Vérifie l&apos;édition avant d&apos;acheter.</p>
                {mayAddIsbn && <IsbnForm volume={v.id} edition={edition.id} />}
                <BuyByTitle name={`${edition.series.title} ${nameOf(v)}`} />
                <Disclosure />
              </div>
            )}
            {offers.length > 0 && (
              <ul className="mt-4">{offers.map((o) => (
                <li key={o.url}>
                  <Offer url={o.url} retailer={o.retailer.name} cents={o.price_cents} />
                  <p className="text-soft">Vérifié le {dayOf(o.checked_at)}, avant taxes</p>
                </li>
              ))}</ul>
            )}
          </section>

          {chapters && <Chapters groups={[chapters]}>
            <KoboLink query={`${chapters.kobo} Tome ${v.number}`}>Ou le tome {v.number} complet en numérique</KoboLink>
          </Chapters>}

          <Versions volume={{ id: v.id, edition: edition.id, title: edition.series.title, number: v.number, isbn }} versions={v.variant} copies={copies} ordered={orders.map((o) => o.variant_id)} wished={v.variant.filter((x) => x.variant_wish?.length).map((x) => x.id)} visitor={!userId} />

          {series.length > 1 && <section>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 className="subtitle">Dans la série</h2>
              <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href={`/edition/${edition.id}`}>Voir les {count}</Link>
            </div>
            <p>
              {userId && mine > 0 ? `Tu as ${mine} des ${count}${missing > 0 ? `, il t'en manque ${missing}` : mine === series.length ? " : série complète" : ", rien ne manque pour l'instant"}.` : `${count} en français.`}
              {edition.status === "finished" ? " Série terminée." : lastYear > 0 && ` Dernier tome paru en ${lastYear}.`}
            </p>
            {userId && <div className="mt-3"><Shelf numbers={numbered.map((s) => s.number!)} owned={numbered.filter((s) => s.owned).map((s) => s.number!)} upcoming={numbered.filter((s) => (s.upcoming || s.ordered) && !s.owned).map((s) => s.number!)} /></div>}
            <ul className="rail mt-4 pt-1">
              {ribbon.map((s) => (
                <li key={s.id} className="w-24 shrink-0 snap-start sm:w-28">
                  <Link className="block" href={`/tome/${s.id}`} aria-current={s.id === v.id ? "page" : undefined} aria-label={`${nameOf(s)}${s.owned ? ", tu l'as" : s.ordered ? ", commandé" : ""}`}>
                    <Cover className={`${!userId || s.owned || s.id === v.id ? "" : "ghost"} ${s.id === v.id ? "ring-3 ring-next" : ""}`} volume={s.id} title={edition.series.title} number={s.number ?? "HS"} />
                    <span className="mt-1.5 flex items-center justify-center gap-1.5 text-sm font-bold tabular-nums">
                      {s.number ?? "HS"}
                      {s.owned && <svg aria-hidden viewBox="0 0 12 12" className="size-4 rounded-full bg-next stroke-paper p-0.5"><path d="m2.5 6.3 2.3 2.3 4.7-5" fill="none" strokeWidth="2" /></svg>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>}

          <AuthorRail works={byAuthors(cards, edition.series.id)} authors={cards.find((c) => c.series_id === edition.series.id)?.authors ?? authors} />
          <AlikeRail works={inSameSpirit(cards, edition.series.id)} />

          <section>
            <h2 className="subtitle">Le livre</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              {facts.map(([term, value]) => <div key={term} className="min-w-0"><dt className="text-sm text-soft">{term}</dt><dd className="font-bold break-words">{value}</dd></div>)}
            </dl>
            <p className="mt-4 text-sm text-soft">{isbn && HOSTED_COVERS.has(isbn) ? "Couverture de l'éditeur. Informations" : "Couverture et informations"} : Bibliothèque nationale de France{isbn && fact("cover_hash") ? <> et <a className="underline" href={`https://inventaire.io/entity/isbn:${isbn}`}>Inventaire</a></> : isbn && fact("cover_id") ? <> et <a className="underline" href={`https://openlibrary.org/isbn/${isbn}`}>Open Library</a></> : null}.{source && ` Récupération : informations le ${read_at}${fromBnf ? `, couverture le ${seen_at}` : ""}.`}</p>
          </section>

          {owned && (
            <section>
              <h2 className="subtitle">Prêt</h2>
              {copies.filter((c) => c.lent_to).map((c) => (
                <form key={c.id} action={giveBack} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <input type="hidden" name="volume" value={v.id} />
                  <input type="hidden" name="copy" value={c.id} />
                  <p className="break-words">{copies.length > 1 && `${nameOfCopy(c)} : p`}{copies.length === 1 && "P"}rêté à <strong>{c.lent_to}</strong> le {formatDay(c.lent_on!)}</p>
                  <button className="button-quiet">On me l&apos;a rendu</button>
                </form>
              ))}
              {copies.some((c) => !c.lent_to) && <LendForm volume={v.id} copies={copies.filter((c) => !c.lent_to).map((c) => ({ id: c.id, name: nameOfCopy(c) }))} />}
            </section>
          )}

          {userId && date.qc_date_status !== "confirmed" && <section id="date-quebec" className="scroll-mt-20">
            <h2 className="subtitle">Date de sortie au Québec</h2>
            <DateForm volume={v.id} date={date.qc_date_status === "mine" ? date.qc_date : null} />
          </section>}
        </div>
      </main>
    </>
  );
}

const Chevron = ({ back = false }: { back?: boolean }) => (
  <svg aria-hidden viewBox="0 0 12 12" className={`size-3 fill-none stroke-current ${back ? "order-first rotate-180" : ""}`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m4 1.5 4.5 4.5L4 10.5" /></svg>
);
