import type { Metadata } from "next";
import Link from "next/link";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { Shelf } from "@/components/shelf";
import { formatRanges } from "@/lib/ranges";
import { requireUser } from "@/lib/supabase/server";
import type { Shelf as ShelfRow } from "@/lib/types";

export const metadata: Metadata = { title: "Ma collection" };

type Best = { id: number; cover: { id: number; number: number | null }[]; mine: { id: number; number: number | null }[] };
type Want = { edition_id: number; title: string; volume_id: number; number: number | null; label: string | null };
const VIEWS = [["", "Toutes"], ["incompletes", "À compléter"], ["completes", "Complètes"]] as const;

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export default async function CollectionPage({ searchParams }: { searchParams: Promise<{ voir?: string | string[] }> }) {
  const { supabase } = await requireUser();
  const { voir } = await searchParams;
  const latest = { ascending: false, nullsFirst: false };
  const [{ data, error }, loans, wants, covers] = await Promise.all([
    supabase.from("my_shelf").select("*").order("title").order("edition_id"),
    supabase.from("my_loans").select("copy_id", { count: "exact", head: true }),
    supabase.from("my_wants").select("edition_id, title, volume_id, number, label").eq("started", true).order("missing").order("title").order("edition_id").limit(12),
    // La couverture du dernier tome possédé, sinon celle du dernier tome paru.
    supabase.from("edition").select("id, follow!inner(edition_id), cover:volume(id, number), mine:volume(id, number, copy!inner(id))")
      .order("number", { referencedTable: "cover", ...latest }).limit(3, { referencedTable: "cover" })
      .order("number", { referencedTable: "mine", ...latest }).limit(3, { referencedTable: "mine" }),
  ]);
  const failed = error ?? loans.error ?? wants.error ?? covers.error;
  if (failed) throw failed;
  const shelves = data as ShelfRow[];
  const best = new Map((covers.data as unknown as Best[]).map((e) => [e.id, e.mine.length ? e.mine : e.cover]));
  const unread = shelves.reduce((n, s) => { const read = new Set(s.read); return n + s.owned.filter((v) => !read.has(v)).length; }, 0);
  const owned = shelves.reduce((n, s) => n + s.owned.length, 0);
  const lacking = (s: ShelfRow) => s.numbers.length - s.owned.length - s.upcoming.length;
  const missing = shelves.reduce((n, s) => n + lacking(s), 0);
  const view = VIEWS.find(([key]) => key === voir)?.[0] ?? "";
  const shown = shelves.filter((s) => view === "" || (view === "completes") === (s.numbers.length > 0 && lacking(s) === 0));

  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 pb-16">
        <h1 className="title">Ma collection</h1>
        {shelves.length === 0 ? (
          <div className="mt-4 max-w-lg space-y-5">
            <p className="text-lg">Ta bibliothèque est vide. Choisis une série au catalogue, puis indique les tomes que tu as.</p>
            <Link className="button" href="/catalogue">Ouvrir le catalogue</Link>
          </div>
        ) : (
          <>
            <p className="mt-1 text-lg text-soft">Tu as {plural(owned, "tome")}. Il t&apos;en manque {missing} sur {plural(shelves.length, "série")}.</p>
            {(unread > 0 || loans.count! > 0) && <nav aria-label="Mes listes" className="mt-4 flex flex-wrap gap-2">
              {unread > 0 && <Link className="button-quiet" href="/lecture">À lire ({unread})</Link>}
              {loans.count! > 0 && <Link className="button-quiet" href="/prets">Prêtés ({loans.count})</Link>}
            </nav>}

            {wants.data!.length > 0 && (
              <section className="mt-8">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="subtitle">Les prochains à trouver</h2>
                  <Link className="inline-flex min-h-11 items-center font-bold text-next underline-offset-4 hover:underline" href="/achats">À acheter</Link>
                </div>
                <ul className="rail">
                  {(wants.data as Want[]).map((w) => (
                    <li key={w.edition_id} className="w-28 shrink-0 snap-start sm:w-32">
                      <Link className="group block" href={`/tome/${w.volume_id}`}>
                        <Cover volume={w.volume_id} title={w.title} number={w.number} eager />
                        <span className="mt-2 block truncate font-bold group-hover:underline">{w.title}</span>
                        <span className="block text-sm text-soft">{w.label ?? `Tome ${w.number}`}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-8">
              <h2 className="subtitle">Mes séries</h2>
              <nav aria-label="Filtrer mes séries" className="mt-3 flex flex-wrap gap-2">
                {VIEWS.map(([key, name]) => (
                  <Link key={key} scroll={false} href={key ? `/collection?voir=${key}` : "/collection"} aria-current={view === key ? "true" : undefined}
                    className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-soft hover:text-ink aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:font-bold aria-[current=true]:text-paper">{name}</Link>
                ))}
              </nav>
              {shown.length === 0 && <p className="mt-5">{view === "completes" ? "Aucune série complète pour l'instant." : "Rien à compléter : toutes tes séries sont à jour."}</p>}
              <ul className="mt-5 grid grid-cols-3 gap-x-3 gap-y-7 sm:gap-x-5 md:grid-cols-4 lg:grid-cols-6">
                {shown.map((s, i) => {
                  const have = new Set([...s.owned, ...s.upcoming]);
                  const gaps = s.numbers.filter((n) => !have.has(n));
                  const cover = best.get(s.edition_id);
                  return (
                    <li key={s.edition_id}>
                      <Link className="group block" href={`/edition/${s.edition_id}`}>
                        <Cover className={s.owned.length ? "" : "ghost"} volume={cover?.map((v) => v.id)} title={s.title} number={cover?.[0]?.number} eager={i < 6} />
                        <span className="mt-3 block"><Shelf numbers={s.numbers} owned={s.owned} upcoming={s.upcoming} /></span>
                        <h3 className="mt-2 text-[15px] font-bold leading-snug group-hover:underline">{s.title}</h3>
                      </Link>
                      <p className="text-sm text-soft">{s.publisher}{s.edition_name !== "Simple" && `, édition ${s.edition_name}`}</p>
                      <p className="mt-1 text-sm">
                        {s.numbers.length === 0 ? "Tomes pas encore au catalogue" : gaps.length === 0 ? "Rien ne manque"
                          : s.owned.length === 0 ? `Aucun tome sur ${s.numbers.length - s.upcoming.length}` : `Il manque ${formatRanges(gaps, s.numbers)}`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </main>
    </>
  );
}
