import type { Metadata } from "next";
import Link from "next/link";
import { giveBack } from "@/app/actions";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { formatDay } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Prêtés" };

type Loan = { copy_id: number; volume_id: number; title: string; number: number | null; label: string | null; variant_name: string | null; lent_to: string; lent_on: string };

export default async function LoansPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("my_loans").select("*").order("lent_on").order("copy_id");
  if (error) throw error;
  const loans = data as Loan[];
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        <div>
          <PageTitle tomo="prets">
            <h1 className="title">Prêtés</h1>
            <p className="mt-2 text-lg">{loans.length ? "Les plus vieux prêts sont en haut." : "Tous tes tomes sont chez toi. Pour en prêter un, ouvre sa fiche."}</p>
          </PageTitle>
        </div>
        <ul className="rows">
          {loans.map((l) => (
            <li key={l.copy_id} className="row">
              <Cover volume={l.volume_id} title={l.title} number={l.number} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${l.volume_id}`}>{l.title}, {l.label ?? `tome ${l.number}`}{l.variant_name && `, ${l.variant_name}`}</Link></h2>
                <p className="break-words">À {l.lent_to}, depuis le {formatDay(l.lent_on)}</p>
              </div>
              <form action={giveBack}>
                <input type="hidden" name="volume" value={l.volume_id} />
                <input type="hidden" name="copy" value={l.copy_id} />
                <button className="button-quiet">Rendu<span className="sr-only"> : {l.title}, {l.label ?? `tome ${l.number}`}</span></button>
              </form>
            </li>
          ))}
        </ul>
        {loans.length === 0 && <Link className="button-quiet" href="/collection">Retour à ma collection</Link>}
      </main>
    </>
  );
}
