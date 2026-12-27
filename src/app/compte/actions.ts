"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { matchEditions, parseCollection, type CatalogueEdition } from "@/lib/collection-csv";
import { requireUser } from "@/lib/supabase/server";

export type ImportState = { error?: string; message?: string; problems?: string[] };

export async function setAlerts(form: FormData) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_alerts", { turn_on: form.get("on") === "1" });
  if (error) throw error;
  revalidatePath("/compte");
}

export async function importCollection(_: ImportState, form: FormData): Promise<ImportState> {
  const { supabase } = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choisis un fichier CSV." };
  if (file.size > 500_000) return { error: "Le fichier dépasse 500 Ko." };
  let parsed;
  try {
    parsed = parseCollection(await file.text());
  } catch (e) {
    return { error: `Fichier illisible. ${(e as Error).message}` };
  }
  if (!parsed.entries.length) return { error: "Aucun tome possédé dans ce fichier.", problems: parsed.problems };

  const catalogue: CatalogueEdition[] = [];
  const slugs = [...new Set(parsed.entries.map((e) => e.slug))];
  for (let i = 0; i < slugs.length; i += 100) {
    const { data, error } = await supabase.from("edition").select("id, name, publisher(name), series!inner(slug)").in("series.slug", slugs.slice(i, i + 100));
    if (error) throw error;
    catalogue.push(...(data as unknown as CatalogueEdition[]));
  }
  const { items, problems } = matchEditions(parsed.entries, catalogue);
  const { data: added, error } = await supabase.rpc("import_owned", { items });
  if (error) throw error;
  if (form.get("read") === "on") {
    const { error } = await supabase.rpc("mark_read", { items });
    if (error) throw error;
  }
  return { message: !added ? "Rien à ajouter : tu avais déjà ces tomes." : added === 1 ? "1 tome ajouté." : `${added} tomes ajoutés.`, problems: [...parsed.problems, ...problems] };
}

export async function deleteAccount(form: FormData) {
  const { supabase } = await requireUser();
  if (form.get("confirm") !== "on") redirect("/compte");
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
  await supabase.auth.signOut({ scope: "local" });
  redirect("/connexion");
}
