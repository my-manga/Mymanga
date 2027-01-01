import { collectionToCsv, type Extra } from "@/lib/collection-csv";
import { requireUser } from "@/lib/supabase/server";
import type { Shelf } from "@/lib/types";

const VOLUME = "volume!inner(number, label, edition(id, name, publisher(name), series(title)))";
type At = { volume: Pick<Extra, "number" | "label" | "edition"> };
type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>;

/** Supabase coupe à 1000 lignes : sans page suivante, une grande collection sortirait tronquée. */
async function everything<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const all: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    all.push(...data!);
    if (data!.length < 1000) return all as T[];
  }
}

export async function GET() {
  const { supabase, userId } = await requireUser();
  const [shelves, special, wishes, specialWishes, loans, ratings, orders] = await Promise.all([
    everything<Shelf>((a, b) => supabase.from("my_shelf").select("*").order("title").order("edition_id").range(a, b)),
    everything<{ variant: { name: string }; volume: { edition_id: number; number: number | null } }>((a, b) => supabase.from("copy").select("variant!inner(name), volume(edition_id, number)").eq("user_id", userId).order("volume_id").order("id").range(a, b)),
    everything<At>((a, b) => supabase.from("wish").select(VOLUME).eq("user_id", userId).order("volume_id").range(a, b)),
    everything<{ variant: { name: string } & At }>((a, b) => supabase.from("variant_wish").select(`variant!inner(name, ${VOLUME})`).eq("user_id", userId).order("variant_id").range(a, b)),
    everything<At & { lent_to: string; lent_on: string }>((a, b) => supabase.from("copy").select(`lent_to, lent_on, ${VOLUME}`).eq("user_id", userId).not("lent_to", "is", null).order("id").range(a, b)),
    everything<At & { stars: number }>((a, b) => supabase.from("rating").select(`stars, ${VOLUME}`).eq("user_id", userId).order("volume_id").range(a, b)),
    everything<At & { ordered_on: string; note: string | null; variant: { name: string } | null }>((a, b) => supabase.from("book_order").select(`ordered_on, note, variant(name), ${VOLUME}`).eq("user_id", userId).order("id").range(a, b)),
  ]);
  const extras: Extra[] = [
    ...wishes.map((w) => ({ kind: "wish" as const, text: "", ...w.volume })),
    ...specialWishes.map((w) => ({ kind: "wish" as const, text: w.variant.name, ...w.variant.volume })),
    ...orders.map((o) => ({ kind: "order" as const, text: [o.variant?.name, `le ${o.ordered_on}`, o.note].filter(Boolean).join(", "), ...o.volume })),
    ...loans.map((l) => ({ kind: "loan" as const, text: `prêté à ${l.lent_to} le ${l.lent_on}`, ...l.volume })),
    ...ratings.map((r) => ({ kind: "rating" as const, text: `${r.stars} sur 5`, ...r.volume })),
  ];
  return new Response(collectionToCsv(shelves, special.map((c) => ({ ...c.volume, name: c.variant.name })), extras), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="mymanga.csv"', "Cache-Control": "no-store" },
  });
}
