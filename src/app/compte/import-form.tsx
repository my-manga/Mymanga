"use client";

import { useActionState } from "react";
import { importCollection } from "./actions";

export function ImportForm() {
  const [state, action, pending] = useActionState(importCollection, {});
  return (
    <form action={action} className="space-y-3">
      <label className="sr-only" htmlFor="file">Fichier CSV</label>
      <input className="field py-2" id="file" name="file" type="file" accept=".csv,text/csv" required />
      <label className="flex min-h-11 items-center gap-3"><input className="size-5 accent-next" type="checkbox" name="read" />J&apos;ai déjà lu ces tomes</label>
      <button className="button" disabled={pending}>Importer</button>
      <div role="status">
        <p className={state.error ? "font-bold text-obi" : "font-bold"}>{state.error ?? state.message}</p>
        {!!state.problems?.length && <ul className="mt-2 list-disc pl-5">{state.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      </div>
    </form>
  );
}
