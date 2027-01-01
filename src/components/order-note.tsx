"use client";

import { startTransition, useActionState } from "react";
import { noteOrder } from "@/app/actions";

export function OrderNote({ order, volume, note, open, label }: { order: number; volume: number; note: string | null; open: boolean; label: string }) {
  const [state, action, pending] = useActionState(noteOrder, {});
  return (
    <details open={open}>
      <summary className="min-h-11 cursor-pointer content-center font-bold">{note ? "Modifier la note" : "Ajouter une note"}<span className="sr-only"> : {label}</span></summary>
      {/* Avec « action », React viderait le champ même après une erreur. */}
      <form onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); startTransition(() => action(form)); }} className="max-w-lg space-y-3 pt-1">
        <input type="hidden" name="order" value={order} />
        <input type="hidden" name="volume" value={volume} />
        <label className="block"><span className="mb-1 block">Où tu l&apos;as commandé, le délai, le numéro de commande</span>
          <textarea className="field bg-paper py-2 text-ink" name="note" rows={2} maxLength={200} defaultValue={note ?? ""} placeholder="Ma librairie, environ deux semaines" />
        </label>
        <button className="button-quiet bg-paper text-ink" disabled={pending}>Enregistrer la note</button>
        <p className="text-sm">La date d&apos;aujourd&apos;hui s&apos;inscrit toute seule.</p>
        <p role="alert" className="font-bold text-obi">{state.error}</p>
      </form>
    </details>
  );
}
