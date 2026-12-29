"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { READY } from "./app-prompt";

type Prompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { installPrompt?: Prompt } }

export type Phone = "iphone" | "android" | "ordi";
const LATER = "mymanga-installer-plus-tard";

export const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export function phoneOf(agent = navigator.userAgent, touches = navigator.maxTouchPoints): Phone {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touches > 1)) return "iphone"; // un iPad se dit Mac
  return /Android/.test(agent) ? "android" : "ordi";
}

const watch = (change: () => void) => {
  addEventListener(READY, change); addEventListener("appinstalled", change);
  return () => { removeEventListener(READY, change); removeEventListener("appinstalled", change); };
};
/** « inconnu » tant qu'on est sur le serveur : rien ne clignote. */
export const usePhone = () => useSyncExternalStore(watch, () => isInstalled() ? "installée" as const : phoneOf(), () => "inconnu" as const);
const usePrompt = () => useSyncExternalStore(watch, () => window.installPrompt, () => undefined);

export function InstallButton() {
  const prompt = usePrompt();
  const [done, setDone] = useState(false);
  if (done) return <p role="status" className="font-bold text-next">MyManga est sur ton appareil. Ouvre-la par son icône.</p>;
  if (!prompt) return null;
  return <button className="button" onClick={async () => {
    await prompt.prompt();
    if ((await prompt.userChoice).outcome === "accepted") setDone(true);
    window.installPrompt = undefined; // ne sert qu'une fois
    dispatchEvent(new Event(READY));
  }}>Installer MyManga</button>;
}

const Share = () => <svg aria-hidden viewBox="0 0 24 24" className="ml-1 inline size-5 fill-none stroke-next stroke-2 align-text-bottom [stroke-linecap:round] [stroke-linejoin:round]"><path d="M12 14.5V3M8 6.5 12 3l4 3.5M7 10H5v11h14V10h-2" /></svg>;

const STEPS: Record<Phone, { name: string; steps: React.ReactNode[] }> = {
  iphone: { name: "iPhone et iPad", steps: ["Ouvre cette page dans Safari.", <>Touche Partager<Share />. S&apos;il n&apos;est pas visible, il est derrière les trois points.</>, "Choisis « Sur l'écran d'accueil », puis « Ajouter ».", "Ouvre MyManga par son icône et connecte-toi avec le code reçu par courriel."] },
  android: { name: "Android", steps: [
    <a key="apk" className="button" href="/mymanga.apk" download>Télécharger l&apos;application</a>,
    "Ouvre le fichier mymanga.apk, dans tes téléchargements.",
    "Android demande la permission d'installer depuis ton navigateur. Accepte, reviens en arrière, puis touche « Installer ».",
    <><strong>Android refuse?</strong> Dans Chrome, touche les trois points, puis « Installer l&apos;application » ou « Ajouter à l&apos;écran d&apos;accueil ». C&apos;est presque pareil.</>,
  ] },
  ordi: { name: "Ordinateur", steps: ["Ouvre cette page dans Chrome ou Edge.", "Clique sur l'icône d'installation, à droite dans la barre d'adresse."] },
};

export function InstallGuide() {
  const phone = usePhone();
  if (phone === "installée") return <p className="rounded-2xl bg-sheet p-5 font-bold">Tu es déjà dans l&apos;application. Bonne lecture!</p>;
  const mine: Phone = phone === "inconnu" ? "iphone" : phone;
  const guide = (key: Phone) => <ol className="mt-3 space-y-3">{STEPS[key].steps.map((step, i) => (
    <li key={i} className="flex gap-3"><span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-next text-sm font-bold text-paper">{i + 1}</span><span className="min-w-0">{step}</span></li>
  ))}</ol>;
  return (
    <div className={phone === "inconnu" ? "invisible" : "space-y-6"}>
      {mine !== "android" && <InstallButton />}
      <section className="rounded-2xl bg-sheet p-5"><h2 className="subtitle">Sur {mine === "ordi" ? "ton ordinateur" : mine === "iphone" ? "ton iPhone" : "ton Android"}</h2>{guide(mine)}</section>
      {(Object.keys(STEPS) as Phone[]).filter((k) => k !== mine).map((k) => (
        <details key={k}><summary className="min-h-11 cursor-pointer py-2.5 font-bold marker:text-next">{STEPS[k].name}</summary>{guide(k)}</details>
      ))}
    </div>
  );
}

/** Une seule invitation, sur téléphone, qu'on peut écarter pour de bon. */
export function InstallHint() {
  const phone = usePhone();
  const [hidden, setHidden] = useState(true);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- le choix n'existe que dans le navigateur
  useEffect(() => { setHidden(localStorage.getItem(LATER) !== null); }, []);
  if (hidden || (phone !== "iphone" && phone !== "android")) return null;
  return (
    <aside className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-sheet p-4">
      <p className="min-w-52 flex-1"><strong className="block">Mets MyManga sur ton écran d&apos;accueil</strong>Plein écran, scan à portée de pouce et alertes de sortie.</p>
      <Link className="button" href="/application">Installer</Link>
      <button className="min-h-11 cursor-pointer px-2 underline underline-offset-4" onClick={() => { localStorage.setItem(LATER, "1"); setHidden(true); }}>Non merci</button>
    </aside>
  );
}
