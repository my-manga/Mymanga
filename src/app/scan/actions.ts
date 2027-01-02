"use server";

import { toIsbn13 } from "@/lib/isbn";
import { shops, type Shop } from "@/lib/buy";
import { coverPath } from "@/lib/covers";
import { requireUser } from "@/lib/supabase/server";

export type Found = { cover: string | null; volume_id: number; edition_id: number; title: string; edition_name: string; number: number | null; label: string | null; owned: boolean;
  variant_id: number | null; variant_name: string | null; mine: string[]; jackets: { id: number; name: string; owned: boolean }[] | null;
  orders: { name: string | null; ordered_on: string; note: string | null; noted_on: string | null }[] | null };
export type ScanResult = { isbn: string; found: Found | null; buy: Shop[] };

type Client = Awaited<ReturnType<typeof requireUser>>["supabase"];

async function find(supabase: Client, isbn: string): Promise<Found | null> {
  const { data, error } = await supabase.rpc("find_isbn", { isbn });
  if (error) throw error;
  const found = (data as Omit<Found, "cover">[])[0];
  return found ? { ...found, cover: coverPath(found.volume_id, found.variant_id, false) } : null;
}

function checked(raw: string) {
  const isbn = toIsbn13(raw);
  if (!isbn) throw new Error("ISBN invalide");
  return isbn;
}

export async function lookupIsbn(raw: string): Promise<ScanResult> {
  const { supabase } = await requireUser();
  const isbn = checked(raw);
  const found = await find(supabase, isbn);
  if (!found) {
    const { error } = await supabase.rpc("report_isbn_miss", { isbn });
    if (error) console.error("report_isbn_miss", error.code); // une statistique ne bloque pas le scan
  }
  return { isbn, found, buy: shops(isbn) };
}

/** « jacket » : la jaquette choisie quand plusieurs versions partagent le code-barres. */
export async function addScanned(raw: string, jacket: number | null = null): Promise<ScanResult> {
  const { supabase, userId } = await requireUser();
  const isbn = checked(raw);
  const found = await find(supabase, isbn);
  if (!found) return { isbn, found, buy: shops(isbn) };
  const choice = jacket === null ? null : found.jackets?.find((j) => j.id === jacket);
  if (choice === undefined) throw new Error("version inconnue");
  if (!(choice ?? found).owned) {
    const { error } = await supabase.from("copy").insert({ user_id: userId, volume_id: found.volume_id, variant_id: choice?.id ?? found.variant_id });
    if (error) throw error;
  }
  return { isbn, found: await find(supabase, isbn), buy: shops(isbn) };
}

/** Commandé en librairie ou en ligne, le livre ou sa fiche sous les yeux. */
export async function orderScanned(raw: string): Promise<ScanResult> {
  const { supabase, userId } = await requireUser();
  const isbn = checked(raw);
  const found = await find(supabase, isbn);
  if (!found) return { isbn, found, buy: shops(isbn) };
  const { error } = await supabase.from("book_order").insert({ user_id: userId, volume_id: found.volume_id, variant_id: found.variant_id });
  if (error && error.code !== "23505") throw error;
  return { isbn, found: await find(supabase, isbn), buy: shops(isbn) };
}

/** Associe l'ISBN à un tome, sans l'ajouter : on peut scanner en librairie avant d'acheter. */
export async function linkIsbn(raw: string, edition: number, number: number): Promise<ScanResult | { error: string }> {
  const { supabase, userId } = await requireUser();
  const isbn = checked(raw);
  const { data: volume, error } = await supabase.from("volume").select("id")
    .eq("edition_id", edition).eq("number", number).maybeSingle();
  if (error) throw error;
  if (!volume) return { error: `Le tome ${number} n'est pas au catalogue pour cette série.` };
  const link = await supabase.from("isbn_link").upsert({ user_id: userId, isbn13: isbn, volume_id: volume.id });
  if (link.error) throw link.error;
  return { isbn, found: await find(supabase, isbn), buy: shops(isbn) };
}
