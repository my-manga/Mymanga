"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeepOffline } from "./offline";

const TABS = [["/collection", "Collection"], ["/sorties", "Sorties"], ["/scan", "Scanner"], ["/catalogue", "Catalogue"], ["/compte", "Compte"]] as const;

/** Barre au pouce en bas sur téléphone, menu en haut ailleurs. */
export function Header() {
  const path = usePathname();
  return (
    <>
    <KeepOffline />
    <header className="mx-auto flex max-w-5xl items-center gap-8 px-4 py-4">
      <Link href="/collection" className="font-display text-xl">MyManga</Link>
      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t-2 border-ink bg-sheet pb-[env(safe-area-inset-bottom)] sm:static sm:flex sm:gap-6 sm:border-0 sm:bg-transparent sm:pb-0">
        {TABS.map(([href, name]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
            className="flex min-h-14 items-center justify-center text-[13px] underline-offset-4 hover:underline aria-[current=page]:bg-ink aria-[current=page]:font-bold aria-[current=page]:text-sheet sm:min-h-11 sm:text-base sm:aria-[current=page]:bg-transparent sm:aria-[current=page]:text-ink">
            {name}
          </Link>
        ))}
      </nav>
    </header>
    </>
  );
}
