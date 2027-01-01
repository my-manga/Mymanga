import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { alertConfig, missingSettings, sendAlerts, type DueAlert } from "@/lib/alerts";
import { supabaseEnv } from "@/lib/supabase/env";

export const maxDuration = 60;

export async function GET(request: Request) {
  const missing = missingSettings(process.env);
  if (missing.length) {
    // Dans les journaux de Vercel, avec les noms; la réponse publique n'en dit rien.
    console.error(`Courriels de sortie en panne, réglages absents : ${missing.join(", ")}`);
    return Response.json({ error: "Courriels non configurés." }, { status: 503 });
  }
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return new Response(null, { status: 401 });

  const cfg = alertConfig(process.env);
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!cfg || !key) return Response.json({ error: "Alertes non configurées : voir le README." }, { status: 503 });

  const db = createClient(supabaseEnv().url, key, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("due_alerts");
  if (error) throw error;
  const result = await sendAlerts(data as DueAlert[], cfg, async (a) => {
    const { error } = await db.rpc("mark_alerts_sent", { target: a.user_id, volumes: a.items.map((i) => i.volume_id) });
    if (error) throw error;
  });
  return Response.json(result, { status: result.failed ? 502 : 200 });
}
