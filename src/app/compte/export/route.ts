import { collectionToCsv } from "@/lib/collection-csv";
import { requireUser } from "@/lib/supabase/server";
import type { Shelf } from "@/lib/types";

export async function GET() {
  const { supabase } = await requireUser();
  const [{ data, error }, special] = await Promise.all([
    supabase.from("my_shelf").select("*").order("title").order("edition_id"),
    supabase.from("copy").select("variant!inner(name), volume(edition_id, number)").order("volume_id"),
  ]);
  if (error ?? special.error) throw error ?? special.error;
  const specials = (special.data as unknown as { variant: { name: string }; volume: { edition_id: number; number: number | null } }[])
    .map((c) => ({ ...c.volume, name: c.variant.name }));
  return new Response(collectionToCsv(data as Shelf[], specials), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="mymanga.csv"', "Cache-Control": "no-store" },
  });
}
