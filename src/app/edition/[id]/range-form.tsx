"use client";

import { useActionState } from "react";
import { editRange } from "@/app/actions";

export function RangeForm({ edition }: { edition: number }) {
  const [state, action, pending] = useActionState(editRange, {});
  return (
    <form action={action} className="max-w-xl space-y-2">
      <input type="hidden" name="edition" value={edition} />
      <label className="block font-bold" htmlFor="ranges">Plusieurs tomes à la fois</label>
      <input className="field" id="ranges" name="ranges" defaultValue={state.ranges} placeholder="1 à 49, 88 à 110" required autoComplete="off" />
      <div className="flex gap-2">
        <button className="button" name="intent" value="add" disabled={pending}>Ajouter</button>
        <button className="button-quiet" name="intent" value="remove" disabled={pending}>Retirer</button>
      </div>
      <p role="status" className={state.error ? "font-bold text-obi" : "font-bold"}>{state.error ?? state.message}</p>
    </form>
  );
}
