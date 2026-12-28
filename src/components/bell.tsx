"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { markAlertsSeen } from "@/app/actions";

const KEPT = "mymanga-alertes", EVERY = 10 * 60_000;
const BELL = "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4";
const keep = (n: number) => sessionStorage.setItem(KEPT, JSON.stringify({ n, at: Date.now() }));

export function Bell() {
  const path = usePathname();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (path === "/alertes" || !navigator.onLine) return;
    const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as { n: number; at: number } | null;
    const load = kept && Date.now() - kept.at < EVERY ? Promise.resolve(kept.n)
      : fetch("/alertes/nombre").then((r) => r.json()).then(({ n }: { n: number }) => { keep(n); return n; });
    load.then(setN).catch(() => {}); // sans chiffre, la cloche mène quand même aux alertes
  }, [path]);
  // Le chiffre sur l'icône de l'application installée, là où l'appareil le permet.
  useEffect(() => { void (path === "/alertes" ? navigator.clearAppBadge?.() : n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch(() => {}); }, [n, path]);
  const shown = path === "/alertes" ? 0 : n;
  return (
    <Link href="/alertes" aria-label={shown ? `Alertes, ${shown} ${shown > 1 ? "nouvelles" : "nouvelle"}` : "Alertes"} aria-current={path === "/alertes" ? "page" : undefined}
      className="relative grid size-11 place-items-center rounded-full text-soft hover:text-ink aria-[current=page]:text-next">
      <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"><path d={BELL} /></svg>
      {shown > 0 && <span aria-hidden className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-next px-1 text-center text-xs font-bold leading-5 text-paper tabular-nums">{shown > 99 ? "99+" : shown}</span>}
    </Link>
  );
}

/** Lues à l'ouverture de la page, pas au préchargement d'un lien. */
export function MarkSeen() {
  useEffect(() => { void markAlertsSeen().then(() => keep(0)).catch(() => {}); }, []);
  return null;
}
