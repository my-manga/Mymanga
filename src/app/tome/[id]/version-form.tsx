"use client";

import { startTransition, useActionState, useState } from "react";
import { proposeVersion } from "@/app/actions";
import { KINDS, type Kind } from "@/lib/versions";

export function VersionForm({ volume, edition, hasStandard }: { volume: number; edition: number; hasStandard: boolean }) {
  const [state, action, pending] = useActionState(proposeVersion, {});
  const [kind, setKind] = useState<Kind>("collector");
  return (
    <details className="group mt-4">
      <summary className="button-quiet list-none [&::-webkit-details-marker]:hidden">J&apos;ai une autre version</summary>
      {/* Avec « action », React viderait les champs même après une erreur. */}
      {state.message ? <p role="status" className="mt-3 font-bold">{state.message}</p> : <form onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); startTransition(() => action(form)); }} className="mt-4 max-w-lg space-y-4 rounded-2xl bg-sheet p-5">
        <input type="hidden" name="volume" value={volume} />
        <input type="hidden" name="edition" value={edition} />
        <fieldset>
          <legend className="font-bold">Quel genre?</legend>
          <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
            {(Object.keys(KINDS) as Kind[]).map((k) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-5 accent-next" />{KINDS[k].name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block"><span className="mb-1 block">Son nom, s&apos;il en a un</span><input className="field bg-paper" name="name" maxLength={60} autoComplete="off" placeholder={KINDS[kind].name} /></label>
        <label className="block"><span className="mb-1 block">ISBN, s&apos;il est différent de l&apos;édition standard</span><input className="field bg-paper" name="isbn" inputMode="numeric" maxLength={20} autoComplete="off" placeholder="978…" /></label>
        <label className="block"><span className="mb-1 block">Ce qu&apos;elle a de spécial</span><input className="field bg-paper" name="contents" maxLength={200} autoComplete="off" placeholder="Jaquette réversible et 5 cartes" /></label>
        {hasStandard && <label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" name="both" className="size-5 accent-next" />J&apos;ai aussi l&apos;édition standard</label>}
        <button className="button" disabled={pending}>Ajouter ma version</button>
        <p className="text-sm text-soft">Elle entre tout de suite dans ta collection. On la vérifie avant de la montrer à tout le monde.</p>
        <p role="alert" className="font-bold text-obi">{state.error}</p>
      </form>}
    </details>
  );
}
