"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const KEPT = "mymanga-copie", EVERY = 10 * 60_000;

/** Met à jour la copie hors ligne à chaque visite de la collection, sinon aux dix minutes : elle recharge deux pages lourdes. */
export function KeepOffline() {
  const onCollection = usePathname() === "/collection";
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !navigator.onLine || document.documentElement.hasAttribute("data-copie")) return;
    if (!onCollection && Date.now() - Number(sessionStorage.getItem(KEPT)) < EVERY) return;
    sessionStorage.setItem(KEPT, String(Date.now()));
    navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready)
      .then((r) => r.active?.postMessage("garder")).catch(() => {}); // sans copie, l'app marche quand même
  }, [onCollection]);
  return <p className="copy-note bg-next px-4 text-paper py-2 font-bold" role="status">Pas de réseau : voici ta dernière copie. Tu pourras la modifier une fois connecté.</p>;
}

/** Déconnexion ou compte supprimé : rien ne reste sur l'appareil. */
export function ForgetOffline() {
  useEffect(() => { sessionStorage.removeItem(KEPT); if ("caches" in window) for (const name of ["mymanga-pages-1", "mymanga-couvertures-1"]) void caches.delete(name); }, []);
  return null;
}
