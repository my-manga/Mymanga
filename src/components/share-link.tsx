"use client";

import { useState } from "react";

/** Le menu de partage du téléphone; ailleurs, le lien est copié. */
export function ShareLink({ path, title, open = true }: { path: string; title: string; open?: boolean }) {
  const [note, setNote] = useState("");
  const share = async () => {
    const url = location.origin + path;
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      setNote("Lien copié.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote(`Copie ce lien : ${url}`); // menu fermé : rien à dire
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button" onClick={share}>Envoyer le lien</button>
        {open && <a className="button-quiet bg-paper" href={path}>Voir la page</a>}
      </div>
      <p role="status" className="break-all empty:hidden">{note}</p>
    </div>
  );
}
