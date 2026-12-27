"use client";

import { useActionState } from "react";
import { noteNextRelease } from "@/app/actions";

export function NextForm({ edition, number, title }: { edition: number; number: number; title: string }) {
  const [state, action, pending] = useActionState(noteNextRelease, {});
  return (
    <form action={action} className="mt-2">
      <input type="hidden" name="edition" value={edition} />
      <input type="hidden" name="number" value={number} />
      <div className="flex flex-wrap gap-2">
        <input className="field max-w-44" aria-label={`Date de sortie au Québec, ${title}, tome ${number}`} name="date" type="date" required />
        <button className="button-quiet" disabled={pending}>Noter</button>
      </div>
      <p role="status" className="font-bold text-obi">{state.error}</p>
    </form>
  );
}
