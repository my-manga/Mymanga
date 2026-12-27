"use client";

import { useActionState } from "react";
import { lend } from "@/app/actions";

export function LendForm({ volume, copies }: { volume: number; copies: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState(lend, {});
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="volume" value={volume} />
      {new Set(copies.map((c) => c.name)).size > 1 && (
        <label className="block"><span className="mb-1 block">Lequel?</span>
          <select className="field" name="copy">{copies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </label>
      )}
      <label className="block" htmlFor="to">À qui le prêtes-tu?</label>
      <div className="flex gap-2">
        <input className="field" id="to" name="to" required maxLength={60} autoComplete="off" placeholder="Prénom" />
        <button className="button-quiet shrink-0" disabled={pending}>Prêter</button>
      </div>
      <p role="status" className="font-bold text-obi">{state.error}</p>
    </form>
  );
}
