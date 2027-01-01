"use client";

import { startTransition, useActionState } from "react";
import { addNextVolume } from "@/app/actions";

export function NextVolumeForm({ edition, number }: { edition: number; number: number }) {
  const [state, action, pending] = useActionState(addNextVolume, {});
  return (
    // Avec « action », React viderait le champ même après une erreur.
    <form onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); startTransition(() => action(form)); }} className="max-w-lg space-y-3">
      <input type="hidden" name="edition" value={edition} />
      <input type="hidden" name="number" value={number} />
      <label className="block"><span className="mb-1 block">ISBN, les 13 chiffres sous le code-barres</span><input className="field" name="isbn" inputMode="numeric" maxLength={20} autoComplete="off" placeholder="978…" aria-describedby="isbn-aide" /></label>
      <p id="isbn-aide" className="text-sm text-soft">C&apos;est lui qui donne la couverture, le prix et la date. Tu peux aussi l&apos;ajouter plus tard, sur la fiche du tome.</p>
      <button className="button-quiet" disabled={pending}>Ajouter le tome {number} au catalogue</button>
      <p role="alert" className="font-bold text-obi">{state.error}</p>
    </form>
  );
}
