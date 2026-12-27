"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayInQuebec } from "@/lib/dates";
import { inRanges, parseRanges } from "@/lib/ranges";
import { siteUrl } from "@/lib/site";
import { createClient, createLinkClient, requireUser } from "@/lib/supabase/server";

export type FormState = { error?: string; message?: string; email?: string; ranges?: string };

const idOf = (form: FormData, name: string) => {
  const id = Number(form.get(name));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`${name} invalide`);
  return id;
};

export async function sendCode(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Entre une adresse courriel valide." };
  const supabase = createLinkClient();
  const site = siteUrl();
  const { error } = await supabase.auth.signInWithOtp({ email, options: site ? { emailRedirectTo: `${site}/auth/callback` } : undefined });
  if (error) {
    console.error("sendCode", error.code);
    return { error: error.status === 429
      ? "Trop de demandes. Attends une minute, puis demande un nouveau courriel."
      : "Le courriel n'a pas pu être envoyé. Vérifie l'adresse et réessaie." };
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

/** Ouvre la session portée par le lien du courriel. Renvoie false si elle est refusée. */
export async function openLinkSession(access_token: string, refresh_token: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.auth.setSession({ access_token: String(access_token), refresh_token: String(refresh_token) });
  return !error;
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

/** Coupe ou remet les alertes d'une série, dans le site comme par courriel. */
export async function toggleNotify(form: FormData) {
  const { supabase, userId } = await requireUser();
  const edition_id = idOf(form, "edition");
  const { error } = await supabase.from("follow").update({ notify: form.get("notify") !== "1" }).eq("user_id", userId).eq("edition_id", edition_id);
  if (error) throw error;
  revalidatePath(`/edition/${edition_id}`);
}

/** Sans rafraîchir la page : les nouvelles restent en évidence le temps de les lire. */
export async function markAlertsSeen() {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("alert_seen").upsert({ user_id: userId, seen_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function hideSuggestion(form: FormData) {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("suggestion_hidden").upsert({ user_id: userId, series_id: idOf(form, "series") }, { onConflict: "user_id,series_id", ignoreDuplicates: true });
  if (error) throw error;
  revalidatePath("/suggestions");
}

export async function restoreSuggestions() {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("suggestion_hidden").delete().eq("user_id", userId);
  if (error) throw error;
  revalidatePath("/suggestions");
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

export async function toggleRead(form: FormData) {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const { error } = form.get("read") === "1"
    ? await supabase.from("reading").delete().eq("user_id", userId).eq("volume_id", volume_id)
    : await markRead(supabase, userId, [volume_id]);
  if (error) throw error;
  revalidatePath(`/edition/${idOf(form, "edition")}`);
  revalidatePath(`/tome/${volume_id}`);
  revalidatePath("/lecture");
}

export async function toggleWish(form: FormData) {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const { error } = form.get("wished") === "1"
    ? await supabase.from("wish").delete().eq("user_id", userId).eq("volume_id", volume_id)
    : await supabase.from("wish").upsert({ user_id: userId, volume_id }, { onConflict: "user_id,volume_id", ignoreDuplicates: true });
  if (error) throw error;
  revalidatePath(`/edition/${idOf(form, "edition")}`);
  revalidatePath(`/tome/${volume_id}`);
  revalidatePath("/envies");
}

export async function shareWishes(form: FormData) {
  const { supabase, userId } = await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 40) || null;
  const { error } = await supabase.from("wish_share").upsert({ user_id: userId, name }, { onConflict: "user_id" });
  if (error) throw error;
  revalidatePath("/envies");
}

/** L'ancien lien ne marchera plus jamais : un nouveau partage tire un autre jeton. */
export async function unshareWishes() {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("wish_share").delete().eq("user_id", userId);
  if (error) throw error;
  revalidatePath("/envies");
}

/** Toute la série d'un coup : les tomes parus que je n'ai pas. */
export async function toggleSeriesWish(form: FormData) {
  const { supabase, userId } = await requireUser();
  const edition = idOf(form, "edition");
  const [volumes, dates] = await Promise.all([
    supabase.from("volume").select("id, copy(id)").eq("edition_id", edition),
    supabase.from("volume_qc").select("volume_id").eq("edition_id", edition).eq("upcoming", true),
  ]);
  if (volumes.error ?? dates.error) throw volumes.error ?? dates.error;
  const coming = new Set(dates.data!.map((d) => d.volume_id));
  const all = volumes.data!;
  const { error } = form.get("wished") === "1"
    ? await supabase.from("wish").delete().eq("user_id", userId).in("volume_id", all.map((v) => v.id))
    : await supabase.from("wish").upsert(all.filter((v) => !v.copy.length && !coming.has(v.id)).map((v) => ({ user_id: userId, volume_id: v.id })), { onConflict: "user_id,volume_id", ignoreDuplicates: true });
  if (error) throw error;
  revalidatePath(`/edition/${edition}`);
  revalidatePath("/envies");
}

/** Toucher sa note une deuxième fois l'enlève (0). */
export async function rateVolume(form: FormData) {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const stars = Number(form.get("stars"));
  if (![0, 1, 2, 3, 4, 5].includes(stars)) throw new Error("stars invalide");
  const { error } = stars === 0
    ? await supabase.from("rating").delete().eq("user_id", userId).eq("volume_id", volume_id)
    : await supabase.from("rating").upsert({ user_id: userId, volume_id, stars }, { onConflict: "user_id,volume_id" });
  if (error) throw error;
  revalidatePath(`/tome/${volume_id}`);
}

/** Une série si « edition » est donnée, sinon toute la collection. */
export async function markAllRead(form: FormData) {
  const { supabase } = await requireUser();
  if (!form.get("edition") && form.get("confirm") !== "on") redirect("/lecture");
  const { error } = await supabase.rpc("mark_read", form.get("edition") ? { items: [{ edition: idOf(form, "edition") }] } : {});
  if (error) throw error;
  revalidatePath("/lecture");
}

export async function lend(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const lent_to = String(form.get("to") ?? "").trim();
  if (!lent_to || lent_to.length > 60) return { error: "Entre un nom de 60 caractères ou moins." };
  // Un seul exemplaire à la fois, même avec des doublons.
  const { data, error } = await supabase.from("copy").select("id").eq("user_id", userId).eq("volume_id", volume_id).is("lent_to", null).order("id").limit(1);
  if (error) throw error;
  if (!data[0]) return { error: "Tu n'as pas d'exemplaire à prêter." };
  const res = await supabase.from("copy").update({ lent_to, lent_on: todayInQuebec() }).eq("id", data[0].id);
  if (res.error) throw res.error;
  revalidatePath(`/tome/${volume_id}`);
  return {};
}

export async function giveBack(form: FormData) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("copy").update({ lent_to: null, lent_on: null }).eq("id", idOf(form, "copy"));
  if (error) throw error;
  revalidatePath(`/tome/${idOf(form, "volume")}`);
  revalidatePath("/prets");
}

const BAD_DATE = "Entre une date complète, d'ici trois ans.";
const validRelease = (day: string) => {
  const time = Date.parse(`${day}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && time >= Date.UTC(1980, 0) && time < Date.now() + 3 * 365 * 86_400_000;
};

/** Une date vide ou « Effacer » enlève la note. */
export async function noteRelease(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const released_on = form.get("clear") ? "" : String(form.get("date") ?? "");
  if (released_on && !validRelease(released_on)) return { error: BAD_DATE };
  const { error } = released_on
    ? await supabase.from("release_note").upsert({ user_id: userId, volume_id, released_on }, { onConflict: "user_id,volume_id" })
    : await supabase.from("release_note").delete().eq("user_id", userId).eq("volume_id", volume_id);
  if (error) throw error;
  revalidatePath(`/tome/${volume_id}`);
  revalidatePath("/a-venir");
  return {};
}

/** Date vue en librairie pour un tome pas encore au catalogue : on ajoute le tome, puis la date. */
export async function noteNextRelease(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireUser();
  const released_on = String(form.get("date") ?? "");
  if (!validRelease(released_on)) return { error: BAD_DATE };
  const { data, error } = await supabase.rpc("add_next_volume", { edition: idOf(form, "edition"), expected: idOf(form, "number") });
  if (error?.hint === "limite") return { error: "Tu as ajouté beaucoup de tomes ce mois-ci. Réessaie plus tard." };
  if (error) throw error;
  const note = await supabase.from("release_note").upsert({ user_id: userId, volume_id: data, released_on }, { onConflict: "user_id,volume_id" });
  if (note.error) throw note.error;
  revalidatePath("/a-venir");
  return {};
}

export async function addNextVolume(form: FormData) {
  const { supabase } = await requireUser();
  const edition = idOf(form, "edition");
  const { data, error } = await supabase.rpc("add_next_volume", { edition, expected: idOf(form, "number") });
  if (error?.hint === "limite") redirect(`/edition/${edition}?limite=1`);
  if (error) throw error;
  redirect(`/tome/${data}`);
}

export async function requestSeries(form: FormData) {
  const { supabase } = await requireUser();
  const wanted = String(form.get("title") ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (wanted.length < 2) redirect("/catalogue");
  const { error } = await supabase.rpc("request_series", { wanted });
  if (error && error.hint !== "limite") throw error;
  redirect(`/catalogue?${new URLSearchParams({ q: wanted, demande: error ? "limite" : "1" })}`);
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
  const n = ids.length;
  if (form.get("list") === "reading") {
    const { error } = removing ? await supabase.from("reading").delete().eq("user_id", userId).in("volume_id", ids) : await markRead(supabase, userId, ids);
    if (error) throw error;
    revalidatePath(`/edition/${edition}`);
    return { message: `${n} tome${n > 1 ? "s" : ""} ${removing ? "à lire" : `lu${n > 1 ? "s" : ""}`}.` };
  }
  const res = removing
    ? await supabase.from("copy").delete().eq("user_id", userId).in("volume_id", ids)
    : await addMissing(supabase, userId, ids);
  if (res.error) throw res.error;
  revalidatePath(`/edition/${edition}`);
  return { message: `${n} tome${n > 1 ? "s" : ""} ${removing ? "hors de" : "dans"} ta collection.` };
}

/** Un tome déjà lu garde sa première date. */
const markRead = async (supabase: Awaited<ReturnType<typeof createClient>>, user_id: string, ids: number[]) =>
  supabase.from("reading").upsert(ids.map((volume_id) => ({ user_id, volume_id, read_on: todayInQuebec() })), { onConflict: "user_id,volume_id", ignoreDuplicates: true });

async function addMissing(supabase: Awaited<ReturnType<typeof createClient>>, user_id: string, ids: number[]) {
  const { data, error } = await supabase.from("copy").select("volume_id").eq("user_id", user_id).in("volume_id", ids);
  if (error) return { error };
  const have = new Set(data.map((c) => c.volume_id));
  const rows = ids.filter((id) => !have.has(id)).map((volume_id) => ({ user_id, volume_id }));
  return rows.length ? supabase.from("copy").insert(rows) : { error: null };
}
