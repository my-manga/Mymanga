import type { Metadata } from "next";
import Link from "next/link";
import { MarkSeen } from "@/components/bell";
import { Buy, Disclosure } from "@/components/buy";
import { Cover } from "@/components/cover";
import { Header } from "@/components/header";
import { describeQcDate, formatDay, type QcDateStatus } from "@/lib/dates";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Alertes" };

type Alert = { volume_id: number; title: string; edition_name: string; number: number | null; label: string | null; isbn13: string | null; kind: "sorti" | "date" | "paru"; qc_date: string | null; qc_date_status: QcDateStatus; fresh: boolean };

function newsOf({ kind, qc_date, qc_date_status }: Alert) {
  if (kind === "paru") return "Paru en français, date au Québec inconnue";
  if (kind === "date") return `Arrive au Québec : ${describeQcDate(qc_date, qc_date_status)}`;
  return qc_date_status === "announced" ? `Annoncé au Québec pour le ${formatDay(qc_date!)}` : `Sorti au Québec le ${formatDay(qc_date!)}`;
}

export default async function AlertsPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("my_alerts").select("*").order("fresh", { ascending: false }).order("happened_at", { ascending: false }).order("title").order("volume_id").limit(100);
  if (error) throw error;
  const list = data as Alert[];
  const groups = [["Depuis ta dernière visite", list.filter((a) => a.fresh)], ["Déjà vues", list.filter((a) => !a.fresh)]] as const;
  return (
    <>
      <Header />
      <MarkSeen />
      <main id="contenu" className="mx-auto max-w-3xl space-y-8 px-4 pb-16">
        <div>
          <h1 className="title">Alertes</h1>
          <p className="mt-2 text-lg">{list.length ? "Les tomes qui te manquent et qui viennent de sortir, ou dont on connaît maintenant la date." : "Rien de nouveau dans tes séries. Dès qu'un tome sort ou reçoit une date, il apparaît ici."}</p>
          <p className="mt-1 text-soft">Pour couper une série, ouvre-la et touche « Couper les alertes ». Les courriels se règlent dans <Link className="underline underline-offset-4" href="/compte">ton compte</Link>.</p>
          {list.some((a) => a.isbn13) && <Disclosure />}
        </div>
        {groups.map(([name, alerts]) => alerts.length > 0 && (
          <section key={name}>
            <h2 className="subtitle">{name}</h2>
            <ul className="rows">
              {alerts.map((a) => (
                <li key={a.volume_id} className="row">
                  <Cover volume={a.volume_id} title={a.title} number={a.number} />
                  <div className="min-w-0">
                    <p className={a.kind === "paru" ? "text-soft" : "font-bold text-next"}>{newsOf(a)}</p>
                    <h3 className="text-lg font-bold"><Link className="underline-offset-4 hover:underline" href={`/tome/${a.volume_id}`}>{a.title}, {a.label ?? `tome ${a.number}`}</Link></h3>
                    {a.edition_name !== "Simple" && <p className="text-soft">Édition {a.edition_name}</p>}
                    {a.isbn13 && <Buy isbn={a.isbn13} />}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
