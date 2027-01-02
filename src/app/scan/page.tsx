import type { Metadata } from "next";
import { Disclosure } from "@/components/buy";
import { Header } from "@/components/header";
import { requireUser } from "@/lib/supabase/server";
import { Scanner } from "./scanner";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Scanner" };

export default async function ScanPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("my_shelf").select("edition_id, title, edition_name").order("title");
  if (error) throw error;
  return (
    <>
      <Header />
      <main id="contenu" className="mx-auto max-w-xl px-4 pb-16">
        <PageTitle tomo="scanner">
          <h1 className="title">Scanner un tome</h1>
        </PageTitle>
        <Scanner editions={data.map((e) => ({ id: e.edition_id, name: e.edition_name === "Simple" ? e.title : `${e.title}, édition ${e.edition_name}` }))} disclosure={<Disclosure />} />
      </main>
    </>
  );
}
