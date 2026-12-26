import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { Shelf } from "@/components/shelf";
import { formatRanges } from "@/lib/ranges";
import { requireUser } from "@/lib/supabase/server";
import type { Shelf as ShelfRow } from "@/lib/types";

export const metadata: Metadata = { title: "Ma collection" };

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export default async function CollectionPage() {
  const { supabase } = await requireUser();
  const [{ data, error }, loans] = await Promise.all([
    supabase.from("my_shelf").select("*").order("title").order("edition_id"),
    supabase.from("my_loans").select("copy_id", { count: "exact", head: true }),
  ]);
  if (error ?? loans.error) throw error ?? loans.error;
  const shelves = data as ShelfRow[];
  const unread = shelves.reduce((n, s) => { const read = new Set(s.read); return n + s.owned.filter((v) => !read.has(v)).length; }, 0);
  const owned = shelves.reduce((n, s) => n + s.owned.length, 0);
  const missing = shelves.reduce((n, s) => n + s.numbers.length - s.owned.length - s.upcoming.length, 0);

  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-4 pb-16">
        <h1 className="font-display text-3xl">Ma collection</h1>
        {shelves.length === 0 ? (
          <div className="mt-6 max-w-lg space-y-4">
            <p className="text-lg">Ta bibliothèque est vide. Choisis une série au catalogue, puis indique les tomes que tu as.</p>
            <Link className="button" href="/catalogue">Ouvrir le catalogue</Link>
          </div>
        ) : (
          <>
            <p className="mt-2 text-lg">Tu as {plural(owned, "tome")}. Il t&apos;en manque {missing} sur {plural(shelves.length, "série")}.</p>
            <nav aria-label="Mes listes" className="mt-4 flex flex-wrap gap-2">
              {unread > 0 && <Link className="button-quiet" href="/lecture">À lire ({unread})</Link>}
              {missing > 0 && <Link className="button-quiet" href="/achats">À acheter</Link>}
              {loans.count! > 0 && <Link className="button-quiet" href="/prets">Prêtés ({loans.count})</Link>}
            </nav>
            <ul className="mt-8 space-y-9">
              {shelves.map((s) => {
                const have = new Set([...s.owned, ...s.upcoming]);
                const gaps = s.numbers.filter((n) => !have.has(n));
                return (
                  <li key={s.edition_id} className="grid gap-3 md:grid-cols-[17rem_1fr] md:gap-6">
                    <div>
                      <h2 className="text-xl font-bold leading-snug">
                        <Link className="underline-offset-4 hover:underline" href={`/edition/${s.edition_id}`}>{s.title}</Link>
                      </h2>
                      <p className="text-soft">{s.publisher}{s.edition_name !== "Simple" && `, édition ${s.edition_name}`}</p>
                      <p className="mt-1">
                        {s.numbers.length === 0 ? "Tomes pas encore au catalogue" : gaps.length === 0 ? "Rien ne manque"
                          : s.owned.length === 0 ? `Aucun tome sur ${s.numbers.length - s.upcoming.length}` : `Il manque ${formatRanges(gaps, s.numbers)}`}
                      </p>
                    </div>
                    <Shelf numbers={s.numbers} owned={s.owned} upcoming={s.upcoming} />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
