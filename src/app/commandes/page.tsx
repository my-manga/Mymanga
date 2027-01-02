import type { Metadata } from "next";
import Link from "next/link";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { OrderCard, type Order } from "@/components/order";
import { describeQcDate, type QcDateStatus } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Commandés" };

type Row = Order & { volume_id: number; variant_id: number | null; edition_id: number; title: string; edition_name: string; number: number | null; label: string | null; variant_name: string | null; qc_date: string | null; qc_date_status: QcDateStatus; upcoming: boolean };

export default async function OrdersPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("my_orders").select("*").order("ordered_on").order("id").limit(500);
  if (error) throw error;
  const list = data as Row[];
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-3xl space-y-6 px-4 pb-16">
        <div>
          <PageTitle tomo="commandes">
            <h1 className="title">Commandés</h1>
            <p className="mt-2 text-lg">{list.length ? `${list.length === 1 ? "Un tome s'en vient" : `${list.length} tomes s'en viennent`}. Les plus vieilles commandes sont en haut.` : "Aucune commande en attente. Quand tu commandes un tome, ouvre sa fiche et touche « Je l'ai commandé » : tu ne risques plus de l'acheter deux fois."}</p>
          </PageTitle>
        </div>
        <ul className="rows">
          {list.map((r) => {
            const name = `${r.title}, ${r.label ?? `tome ${r.number}`}`;
            return (
              <li key={r.id} className="row">
                <Cover volume={r.volume_id} version={r.variant_id} title={r.title} number={r.number} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${r.volume_id}`}>{name}</Link></h2>
                  {r.edition_name !== "Simple" && <p className="text-soft">Édition {r.edition_name}</p>}
                  {r.upcoming && <p className="font-bold text-next">Sortie au Québec : {describeQcDate(r.qc_date, r.qc_date_status)}</p>}
                  <OrderCard order={r} volume={r.volume_id} edition={r.edition_id} name={r.variant_name} label={name} />
                </div>
              </li>
            );
          })}
        </ul>
        {list.length === 0 && <Link className="button-quiet" href="/achats">Voir les tomes à acheter</Link>}
      </main>
    </>
  );
}
