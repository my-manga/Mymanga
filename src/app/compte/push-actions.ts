"use server";

import { after } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";
import { requireUser } from "@/lib/supabase/server";
import type { Device } from "@/lib/push";

export async function saveDevice({ endpoint, p256dh, auth }: Device) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("save_device", { device_endpoint: endpoint, device_p256dh: p256dh, device_auth: auth });
  if (error) throw error;
  // Le mot de bienvenue confirme que toute la chaîne marche. S'il échoue ici, le passage de l'heure s'en charge.
  after(() => fetch(`${supabaseEnv().url}/functions/v1/notifications`, { method: "POST", signal: AbortSignal.timeout(20_000) }).catch(() => {}));
}

export async function removeDevice(endpoint: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("remove_device", { device_endpoint: endpoint });
  if (error) throw error;
}
