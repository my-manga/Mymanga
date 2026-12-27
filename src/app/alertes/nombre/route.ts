import { viewer } from "@/lib/supabase/server";

/** Le chiffre sur la cloche. */
export async function GET() {
  const { supabase, userId } = await viewer();
  if (!userId) return Response.json({ n: 0 });
  const { count, error } = await supabase.from("my_alerts").select("volume_id", { count: "exact", head: true }).eq("fresh", true);
  return Response.json({ n: error ? 0 : count }, { headers: { "Cache-Control": "private, no-store" } });
}
