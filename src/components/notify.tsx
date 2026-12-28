"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { removeDevice, saveDevice } from "@/app/compte/push-actions";
import { isInstalled, phoneOf } from "./app";

type State = "inconnu" | "impossible" | "installer" | "refusé" | "non" | "oui";
const MESSAGES: Partial<Record<State, React.ReactNode>> = {
  impossible: "Ce navigateur ne reçoit pas de notifications. La cloche, en haut, montre les mêmes nouvelles.",
  installer: <>Sur iPhone, les notifications marchent seulement dans l&apos;application. <Link className="underline underline-offset-4" href="/application">Installe-la</Link>, puis reviens ici.</>,
  refusé: "Les notifications sont bloquées pour MyManga. Permets-les dans les réglages de ton téléphone ou de ton navigateur, puis reviens ici.",
};
const bytes = (key: string) => Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

async function current(): Promise<State> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return phoneOf() === "iphone" && !isInstalled() ? "installer" : "impossible";
  if (Notification.permission === "denied") return "refusé";
  const worker = await navigator.serviceWorker.getRegistration();
  return Notification.permission === "granted" && await worker?.pushManager.getSubscription() ? "oui" : "non";
}

export function Notify({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("inconnu");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const [fresh, setFresh] = useState(false); // activé à l'instant
  useEffect(() => { void current().then(setState).catch(() => setState("impossible")); }, []);

  async function turnOn() {
    // La permission d'abord : l'iPhone exige qu'elle suive directement le toucher.
    if (await Notification.requestPermission() !== "granted") return;
    await navigator.serviceWorker.register("/sw.js");
    const { pushManager } = await navigator.serviceWorker.ready;
    const device = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
    const { endpoint, keys } = device.toJSON();
    try {
      await saveDevice({ endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth! });
    } catch (e) {
      await device.unsubscribe(); // sinon l'appareil se croirait branché
      throw e;
    }
  }
  async function turnOff() {
    const device = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!device) return;
    await removeDevice(device.endpoint);
    await device.unsubscribe();
  }
  async function toggle() {
    setBusy(true); setProblem(false);
    try { await (state === "oui" ? turnOff() : turnOn()); setFresh(state !== "oui"); } catch { setProblem(true); }
    setState(await current()); setBusy(false);
  }

  if (state === "inconnu") return <p className="min-h-11 text-soft">Vérification de ton appareil…</p>;
  if (MESSAGES[state]) return <p className="text-soft">{MESSAGES[state]}</p>;
  return (
    <div className="space-y-2" aria-live="polite">
      <button className={state === "oui" ? "button-quiet" : "button"} disabled={busy} onClick={toggle}>{busy ? "Un instant…" : state === "oui" ? "Arrêter sur cet appareil" : "Activer sur cet appareil"}</button>
      {fresh && state === "oui" && !busy && <p>C&apos;est activé. Un premier message devrait arriver d&apos;ici une minute.</p>}
      {problem && <p role="alert" className="font-bold text-obi">Ça n&apos;a pas marché. Vérifie ta connexion et réessaie.</p>}
    </div>
  );
}
