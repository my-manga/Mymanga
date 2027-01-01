"use client";

import { startTransition, useActionState } from "react";
import { addIsbn } from "@/app/actions";

export function IsbnForm({ volume, edition }: { volume: number; edition: number }) {
  const [state, action, pending] = useActionState(addIsbn, {});
  return (
    <form onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); startTransition(() => action(form)); }} className="my-4 max-w-lg space-y-3 rounded-2xl bg-sheet p-5">
      <input type="hidden" name="volume" value={volume} />
      <input type="hidden" name="edition" value={edition} />
      <label className="block"><span className="mb-1 block font-bold">Tu as ajouté ce tome. Connais-tu son ISBN?</span><input className="field bg-paper" name="isbn" inputMode="numeric" maxLength={20} autoComplete="off" placeholder="978…" required /></label>
      <button className="button" disabled={pending}>Ajouter l&apos;ISBN</button>
      <p role="alert" className="font-bold text-obi">{state.error}</p>
    </form>
  );
}
