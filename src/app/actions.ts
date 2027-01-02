"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AFTER_LOGIN, resumeAfterLogin } from "@/lib/after-login";
import { todayInQuebec } from "@/lib/dates";
import { toIsbn13 } from "@/lib/isbn";
import { inRanges, parseRanges } from "@/lib/ranges";
import { loginSite } from "@/lib/site";
import { createClient, createLinkClient, requireUser, viewer } from "@/lib/supabase/server";
import { isKind, KINDS } from "@/lib/versions";

export type FormState = { error?: string; message?: string; email?: string; ranges?: string };

const idOf = (form: FormData, name: string) => {
  const id = Number(form.get(name));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`${name} invalide`);
  return id;
};

/** Retient ce que le visiteur voulait, puis l'envoie se connecter. */
async function loginFirst(after: string): Promise<never> {
  (await cookies()).set(AFTER_LOGIN, after, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 3600, path: "/" });
  redirect("/connexion");
}

/** Le scanneur ajoute à une collection : un visiteur se connecte, puis y arrive. */
export async function scanFirst(): Promise<void> {
  const { userId } = await viewer();
  if (userId) redirect("/scan");
  await loginFirst("scan");
}

async function resume(supabase: Awaited<ReturnType<typeof createClient>>) {
  const store = await cookies();
  const after = store.get(AFTER_LOGIN)?.value;
  if (after) store.delete(AFTER_LOGIN);
  return resumeAfterLogin(supabase, after);
}

export async function sendCode(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Entre une adresse courriel valide." };
  const supabase = createLinkClient();
  const site = loginSite((await headers()).get("host"));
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
  redirect(await resume(supabase));
}

/** Ouvre la session portée par le lien du courriel. Renvoie la page où aller, ou null si elle est refusée. */
export async function openLinkSession(access_token: string, refresh_token: string): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.auth.setSession({ access_token: String(access_token), refresh_token: String(refresh_token) });
  return error ? null : resume(supabase);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/connexion");
}

export async function followEdition(form: FormData) {
  const { supabase, userId } = await viewer();
  const edition_id = idOf(form, "edition");
  if (!userId) return loginFirst(`suivre:${edition_id}`);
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
  const { supabase, userId } = await viewer();
  const volume_id = idOf(form, "volume");
  if (!userId) return loginFirst(`tome:${volume_id}`);
  const edition = idOf(form, "edition");
  // L'intention vient de l'écran affiché : un double clic ne défait pas l'action.
  const removing = form.get("owned") === "1";
  if (removing) {
    const { data, error } = await supabase.from("copy").select("variant_id").eq("user_id", userId).eq("volume_id", volume_id);
    if (error) throw error;
    // Un collector ou un double ne part pas d'un seul toucher : la fiche demande lequel retirer.
    if (data.length > 1 || data.some((c) => c.variant_id)) redirect(`/tome/${volume_id}#versions`);
  }
  const { error } = removing
    ? await supabase.from("copy").delete().eq("user_id", userId).eq("volume_id", volume_id).is("variant_id", null)
    : await addMissing(supabase, userId, [volume_id]);
  if (error) throw error;
  revalidatePath(`/edition/${edition}`);
  revalidatePath(`/tome/${volume_id}`);
}

/** Une version de plus, ou à la place de l'édition standard qu'on avait cochée faute de mieux. */
export async function addVersion(form: FormData) {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const variant_id = form.get("variant") ? idOf(form, "variant") : null;
  const copies = await supabase.from("copy").select("id, variant_id").eq("user_id", userId).eq("volume_id", volume_id).order("id");
  if (copies.error) throw copies.error;
  if (!copies.data.some((c) => c.variant_id === variant_id)) { // double clic
    const standard = form.get("replace") === "1" && copies.data.find((c) => c.variant_id === null);
    const { error } = standard
      ? await supabase.from("copy").update({ variant_id }).eq("id", standard.id)
      : await supabase.from("copy").insert({ user_id: userId, volume_id, variant_id });
    if (error) throw error;
  }
  refreshVersions(volume_id, idOf(form, "edition"));
}

export async function removeCopy(form: FormData) {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("copy").delete().eq("user_id", userId).eq("id", idOf(form, "copy"));
  if (error) throw error;
  refreshVersions(idOf(form, "volume"), idOf(form, "edition"));
}

export async function toggleVersionWish(form: FormData) {
  const { supabase, userId } = await requireUser();
  const variant_id = idOf(form, "variant");
  const { error } = form.get("wished") === "1"
    ? await supabase.from("variant_wish").delete().eq("user_id", userId).eq("variant_id", variant_id)
    : await supabase.from("variant_wish").upsert({ user_id: userId, variant_id }, { onConflict: "user_id,variant_id", ignoreDuplicates: true });
  if (error) throw error;
  refreshVersions(idOf(form, "volume"), idOf(form, "edition"));
}

/** Sa propre proposition seulement. L'exemplaire reste, en édition standard. */
export async function withdrawVersion(form: FormData) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("variant").delete().eq("id", idOf(form, "variant"));
  if (error) throw error;
  refreshVersions(idOf(form, "volume"), idOf(form, "edition"));
}

export async function proposeVersion(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const text = (key: string, max: number) => String(form.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const kind = form.get("kind");
  if (!isKind(kind)) return { error: "Choisis le genre de version." };
  const name = text("name", 60) || KINDS[kind].name;
  const raw = text("isbn", 20);
  const isbn = raw ? toIsbn13(raw) : null;
  if (name.length < 2) return { error: "Donne un nom d'au moins deux lettres." };
  if (raw && !isbn) return { error: "Cet ISBN est invalide. Recopie les 13 chiffres sous le code-barres, ou laisse la case vide." };
  const contents = text("contents", 200);
  const { error } = await supabase.rpc("propose_variant", { volume: idOf(form, "volume"), name, kind, isbn, contents: contents.length > 1 ? contents : null, keep_standard: form.get("both") === "on" });
  if (error?.hint === "limite") return { error: "Tu as proposé 40 versions ce mois-ci. Réessaie plus tard." };
  if (error?.hint === "isbn") return { error: "Cet ISBN est déjà celui d'un autre tome ou d'une version au catalogue. Scanne le livre pour la retrouver." };
  if (error?.code === "23505") return { error: "Tu as déjà proposé cette version. Donne-lui un autre nom si elle est différente." };
  if (error) throw error;
  refreshVersions(idOf(form, "volume"), idOf(form, "edition"));
  return { message: `${name} est dans ta collection.` };
}

/** Un tome commandé n'est ni possédé ni manquant. La base l'efface des commandes dès qu'il entre dans la collection. */
export async function placeOrder(form: FormData) {
  const { supabase, userId } = await requireUser();
  const volume_id = idOf(form, "volume");
  const { error } = await supabase.from("book_order").insert({ user_id: userId, volume_id, variant_id: form.get("variant") ? idOf(form, "variant") : null });
  if (error && error.code !== "23505") throw error; // double clic
  refreshVersions(volume_id, idOf(form, "edition"));
}

export async function noteOrder(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireUser();
  const note = String(form.get("note") ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || null;
  const { data, error } = await supabase.from("book_order").update({ note }).eq("user_id", userId).eq("id", idOf(form, "order")).select("id");
  if (error) throw error;
  if (!data.length) return { error: "Cette commande n'existe plus. Recharge la page." };
  revalidatePath(`/tome/${idOf(form, "volume")}`);
  revalidatePath("/commandes");
  return {};
}

export async function receiveOrder(form: FormData) {
  const { supabase, userId } = await requireUser();
  const order = await supabase.from("book_order").select("volume_id, variant_id").eq("user_id", userId).eq("id", idOf(form, "order")).maybeSingle();
  if (order.error) throw order.error;
  if (order.data) { // sinon : double clic
    const { error } = await supabase.from("copy").insert({ user_id: userId, ...order.data });
    if (error) throw error;
  }
  refreshVersions(idOf(form, "volume"), idOf(form, "edition"));
}

export async function cancelOrder(form: FormData) {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("book_order").delete().eq("user_id", userId).eq("id", idOf(form, "order"));
  if (error) throw error;
  refreshVersions(idOf(form, "volume"), idOf(form, "edition"));
}

function refreshVersions(volume: number, edition: number) {
  revalidatePath(`/tome/${volume}`);
  revalidatePath(`/edition/${edition}`);
  for (const path of ["/envies", "/commandes", "/achats", "/a-venir", "/collection"]) revalidatePath(path);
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
  const { data, error } = await supabase.from("copy").select("id").eq("user_id", userId).eq("volume_id", volume_id).is("lent_to", null).order("id");
  if (error) throw error;
  const copy = data.find((c) => String(c.id) === form.get("copy")) ?? data[0];
  if (!copy) return { error: "Tu n'as pas d'exemplaire à prêter." };
  const res = await supabase.from("copy").update({ lent_to, lent_on: todayInQuebec() }).eq("id", copy.id);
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

const BAD_ISBN = "Cet ISBN est invalide. Recopie les 13 chiffres sous le code-barres.";
const ISBN_ERRORS: Record<string, string> = {
  isbn: "Cet ISBN est déjà celui d'un autre tome au catalogue.",
  langue: "Cet ISBN n'est pas celui d'un livre en français. Il commence d'habitude par 978-2 ou 979-10.",
  refus: "Ce tome a déjà un ISBN.",
};

export async function addNextVolume(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const edition = idOf(form, "edition");
  const raw = String(form.get("isbn") ?? "").trim();
  const isbn = raw ? toIsbn13(raw) : null;
  if (raw && !isbn) return { error: BAD_ISBN };
  const { data, error } = await supabase.rpc("add_next_volume", { edition, expected: idOf(form, "number"), isbn });
  if (error?.hint === "limite") return { error: "Tu as déjà ajouté trois tomes à cette série ce mois-ci. Réessaie plus tard." };
  if (error) { const known = ISBN_ERRORS[error.hint ?? ""]; if (known) return { error: known }; throw error; }
  redirect(`/tome/${data}`);
}

export async function addIsbn(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const volume = idOf(form, "volume");
  const isbn = toIsbn13(String(form.get("isbn") ?? ""));
  if (!isbn) return { error: BAD_ISBN };
  const { error } = await supabase.rpc("add_volume_isbn", { volume, isbn });
  if (error) { const known = ISBN_ERRORS[error.hint ?? ""]; if (known) return { error: known }; throw error; }
  refreshVersions(volume, idOf(form, "edition"));
  return {};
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
    ? await supabase.from("copy").delete().eq("user_id", userId).in("volume_id", ids).is("variant_id", null)
    : await addMissing(supabase, userId, ids);
  if (res.error) throw res.error;
  if (removing) {
    const { count, error } = await supabase.from("copy").select("id", { count: "exact", head: true }).eq("user_id", userId).in("volume_id", ids);
    if (error) throw error;
    if (count) {
      revalidatePath(`/edition/${edition}`);
      return { message: `C'est retiré, sauf ${count === 1 ? "une version spéciale" : `${count} versions spéciales`}. Ouvre la fiche du tome pour l'enlever.` };
    }
  }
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
