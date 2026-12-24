import { createClient } from "./supabase/server";

export async function unsubscribe(token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) return false;
  const supabase = await createClient();
  const { error } = await supabase.rpc("unsubscribe_alerts", { unsubscribe_token: token });
  if (error) throw error;
  return true;
}
