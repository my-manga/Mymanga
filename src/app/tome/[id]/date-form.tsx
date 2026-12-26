"use client";

import { useActionState } from "react";
import { noteRelease } from "@/app/actions";

export function DateForm({ volume, date }: { volume: number; date: string | null }) {
  const [state, action, pending] = useActionState(noteRelease, {});
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="volume" value={volume} />
      <label className="block" htmlFor="date">{date ? "Ta date de sortie au Québec" : "Tu connais la date de sortie au Québec?"}</label>
      <div className="flex flex-wrap gap-2">
        <input key={date} className="field max-w-52" id="date" name="date" type="date" defaultValue={date ?? ""} min="1980-01-01" />
        <button className="button-quiet" disabled={pending}>Noter</button>
        {date && <button className="button-quiet" name="clear" value="1" formNoValidate disabled={pending}>Effacer</button>}
      </div>
      <p role="status" className="font-bold text-obi">{state.error}</p>
    </form>
  );
}
