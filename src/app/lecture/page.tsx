import type { Metadata } from "next";
import Link from "next/link";
import { markAllRead, toggleRead } from "@/app/actions";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { requireUser } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "À lire" };

type Next = { edition_id: number; title: string; edition_name: string; volume_id: number; number: number | null; label: string | null; unread: number; started: boolean };

export default async function ReadingPage() {
  const { supabase } = await requireUser();
  // Les séries en cours de lecture d'abord, la plus récente en tête.
  const { data, error } = await supabase.from("my_reading").select("*").order("last_read", { ascending: false, nullsFirst: false }).order("title").order("edition_id");
  if (error) throw error;
  const list = data as Next[];
  const groups = [["En cours", list.filter((r) => r.started)], ["Pas commencées", list.filter((r) => !r.started)]] as const;
  const total = list.reduce((n, r) => n + r.unread, 0);
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-8 px-4 pb-16">
        <div>
          <PageTitle tomo="lecture">
            <h1 className="title">À lire</h1>
            <p className="mt-2 text-lg">{total === 0 ? "Tu as lu tous les tomes de ta collection." : `${total === 1 ? "Un tome t'attend" : `${total} tomes t'attendent`} dans ta collection.`}</p>
          </PageTitle>
        </div>
        {total > 20 && (
          <details className="rounded-2xl bg-sheet px-5 py-3">
            <summary className="min-h-11 cursor-pointer content-center font-bold">J&apos;ai déjà lu toute ma collection</summary>
            <form action={markAllRead} className="space-y-3 pb-2">
              <p>Les {total} tomes seront marqués comme lus. Tu pourras ensuite remettre « à lire » ceux qui t&apos;attendent vraiment, à partir de chaque série.</p>
              <label className="flex min-h-11 items-center gap-3"><input className="size-5 accent-next" type="checkbox" name="confirm" required />Je confirme</label>
              <button className="button">Tout marquer comme lu</button>
            </form>
          </details>
        )}
        {groups.map(([name, rows]) => rows.length > 0 && (
          <section key={name}>
            <h2 className="subtitle">{name}</h2>
            <ul className="rows">
              {rows.map((r) => (
                <li key={r.edition_id} className="row">
                  <Cover volume={r.volume_id} title={r.title} number={r.number} />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/edition/${r.edition_id}?vue=lecture`}>{r.title}</Link></h3>
                    {r.edition_name !== "Simple" && <p className="text-soft">Édition {r.edition_name}</p>}
                    <p>Prochain : {r.label ?? `tome ${r.number}`}{r.unread > 1 && `, ${r.unread} à lire`}</p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                  <form action={toggleRead}>
                    <input type="hidden" name="edition" value={r.edition_id} />
                    <input type="hidden" name="volume" value={r.volume_id} />
                    <input type="hidden" name="read" value="0" />
                    <button className="button w-full">Lu<span className="sr-only"> : {r.title}, {r.label ?? `tome ${r.number}`}</span></button>
                  </form>
                  {r.unread > 1 && <form action={markAllRead}>
                    <input type="hidden" name="edition" value={r.edition_id} />
                    <button className="button-quiet">Tout lu<span className="sr-only"> : {r.title}</span></button>
                  </form>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {total === 0 && <Link className="button-quiet" href="/collection">Retour à ma collection</Link>}
      </main>
    </>
  );
}
