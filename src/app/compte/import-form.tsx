"use client";

import { useActionState } from "react";
import { importCollection } from "./actions";

export function ImportForm() {
  const [state, action, pending] = useActionState(importCollection, {});
  return (
    <form action={action} className="space-y-3">
      <label className="sr-only" htmlFor="file">Fichier CSV</label>
      <input className="field py-2" id="file" name="file" type="file" accept=".csv,text/csv" required />
      <button className="button" disabled={pending}>Importer</button>
      <div role="status">
        <p className={state.error ? "font-bold text-obi" : "font-bold"}>{state.error ?? state.message}</p>
        {!!state.problems?.length && <ul className="mt-2 list-disc pl-5">{state.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      </div>
    </form>
  );
}
