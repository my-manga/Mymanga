import type { Metadata } from "next";
import Link from "next/link";
import { toggleRead } from "@/app/actions";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "À lire" };

type Next = { edition_id: number; title: string; edition_name: string; volume_id: number; number: number | null; label: string | null; unread: number; last_read: string | null };

export default async function ReadingPage() {
  const { supabase } = await requireUser();
  // Les séries en cours de lecture d'abord, la plus récente en tête.
  const { data, error } = await supabase.from("my_reading").select("*").order("last_read", { ascending: false, nullsFirst: false }).order("title").order("edition_id");
  if (error) throw error;
  const list = data as Next[];
  const groups = [["En cours", list.filter((r) => r.last_read)], ["Pas commencées", list.filter((r) => !r.last_read)]] as const;
  const total = list.reduce((n, r) => n + r.unread, 0);
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl space-y-8 px-4 pb-16">
        <div>
          <h1 className="title">À lire</h1>
          <p className="mt-2 text-lg">{total === 0 ? "Tu as lu tous les tomes de ta collection." : `${total === 1 ? "Un tome t'attend" : `${total} tomes t'attendent`} dans ta collection.`}</p>
        </div>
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
                  <form action={toggleRead}>
                    <input type="hidden" name="edition" value={r.edition_id} />
                    <input type="hidden" name="volume" value={r.volume_id} />
                    <input type="hidden" name="read" value="0" />
                    <button className="button shrink-0">Lu<span className="sr-only"> : {r.title}, {r.label ?? `tome ${r.number}`}</span></button>
                  </form>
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
