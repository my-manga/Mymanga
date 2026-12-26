"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { inRanges, parseRanges } from "@/lib/ranges";
import { siteUrl } from "@/lib/site";
import { createClient, requireUser } from "@/lib/supabase/server";

export type FormState = { error?: string; message?: string; email?: string; ranges?: string };

const idOf = (form: FormData, name: string) => {
  const id = Number(form.get(name));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`${name} invalide`);
  return id;
};

export async function sendCode(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Entre une adresse courriel valide." };
  const supabase = await createClient();
  const site = siteUrl();
  const { error } = await supabase.auth.signInWithOtp({ email, options: site ? { emailRedirectTo: `${site}/auth/callback` } : undefined });
  if (error) {
    console.error("sendCode", error.code);
    return { error: error.status === 429
      ? "Trop de demandes. Attends une minute, puis demande un nouveau code."
      : "Le code n'a pas pu être envoyé. Vérifie l'adresse et réessaie." };
  }
  return { email };
}

export async function verifyCode(prev: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "");
  const token = String(form.get("code") ?? "").replace(/\s/g, "");
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) return { ...prev, error: "Ce code est invalide ou expiré. Vérifie-le ou demandes-en un autre." };
  redirect("/collection");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/connexion");
}

export async function followEdition(form: FormData) {
  const { supabase, userId } = await requireUser();
  const edition_id = idOf(form, "edition");
  const { error } = await supabase.from("follow")
    .upsert({ user_id: userId, edition_id }, { onConflict: "user_id,edition_id", ignoreDuplicates: true });
  if (error) throw error;
  redirect(`/edition/${edition_id}`);
}

export async function unfollowEdition(form: FormData) {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("follow").delete().eq("user_id", userId).eq("edition_id", idOf(form, "edition"));
  if (error) throw error;
  redirect("/collection");
}

export async function toggleVolume(form: FormData) {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const edition = idOf(form, "edition");
  // L'intention vient de l'écran affiché : un double clic ne défait pas l'action.
  const { error } = form.get("owned") === "1"
    ? await supabase.from("copy").delete().eq("user_id", userId).eq("volume_id", volume_id)
    : await addMissing(supabase, userId, [volume_id]);
  if (error) throw error;
  revalidatePath(`/edition/${edition}`);
  revalidatePath(`/tome/${volume_id}`);
}

export async function editRange(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireUser();
  const edition = idOf(form, "edition");
  const ranges = String(form.get("ranges") ?? "");
  const parsed = parseRanges(ranges);
  if (!parsed.ok) return { error: parsed.error, ranges };

  const { data: volumes, error } = await supabase.from("volume").select("id, number").eq("edition_id", edition);
  if (error) throw error;
  const ids = volumes.filter((v) => v.number !== null && inRanges(Number(v.number), parsed.ranges)).map((v) => v.id);
  if (!ids.length) return { error: "Aucun de ces tomes n'est au catalogue pour cette édition.", ranges };

  const removing = form.get("intent") === "remove";
  const res = removing
    ? await supabase.from("copy").delete().eq("user_id", userId).in("volume_id", ids)
    : await addMissing(supabase, userId, ids);
  if (res.error) throw res.error;
  revalidatePath(`/edition/${edition}`);
  const n = ids.length;
  return { message: `${n} tome${n > 1 ? "s" : ""} ${removing ? "hors de" : "dans"} ta collection.` };
}

async function addMissing(supabase: Awaited<ReturnType<typeof createClient>>, user_id: string, ids: number[]) {
  const { data, error } = await supabase.from("copy").select("volume_id").eq("user_id", user_id).in("volume_id", ids);
  if (error) return { error };
  const have = new Set(data.map((c) => c.volume_id));
  const rows = ids.filter((id) => !have.has(id)).map((volume_id) => ({ user_id, volume_id }));
  return rows.length ? supabase.from("copy").insert(rows) : { error: null };
}
