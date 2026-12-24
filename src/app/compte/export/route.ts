import { collectionToCsv } from "@/lib/collection-csv";
import { requireUser } from "@/lib/supabase/server";
import type { Shelf } from "@/lib/types";

export async function GET() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("my_shelf").select("*").order("title").order("edition_id");
  if (error) throw error;
  return new Response(collectionToCsv(data as Shelf[]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="mymanga.csv"', "Cache-Control": "no-store" },
  });
}
