"use client";

import { useEffect, useState } from "react";
import { openLinkSession } from "@/app/actions";

/** Lien du courriel : Supabase met la session après le « # », que seul le navigateur peut lire. */
export function LinkSession({ expired }: { expired: boolean }) {
  const [state, setState] = useState<"none" | "opening" | "expired">(expired ? "expired" : "none");
  useEffect(() => {
    const hash = new URLSearchParams(location.hash.slice(1));
    const access = hash.get("access_token"), refresh = hash.get("refresh_token");
    if (!access && !hash.has("error")) return;
    history.replaceState(null, "", location.pathname); // la session ne reste ni dans l'adresse ni dans l'historique
    const open = async () => {
      if (!access || !refresh) return setState("expired");
      setState("opening");
      const next = await openLinkSession(access, refresh).catch(() => null);
      if (next) location.replace(next);
      else setState("expired");
    };
    void open();
  }, []);
  if (state === "none") return null;
  return state === "opening"
    ? <p role="status" className="font-bold">Connexion en cours…</p>
    : <p role="alert" className="font-bold text-obi">Ce lien a déjà servi ou il est expiré. Demande-en un nouveau.</p>;
}
