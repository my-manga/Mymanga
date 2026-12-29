"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "./bell";
import { KeepOffline } from "./offline";

const TABS = [
  ["/collection", "Collection", "M4 4h4v16H4zM10 4h4v16h-4zM16.2 5l3.6-.8 3 15.2-3.6.8z"],
  ["/nouveautes", "Nouveautés", "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"],
  ["/scan", "Scanner", "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8.5v7M12 8.5v7M16 8.5v7"],
  ["/a-venir", "À venir", "M4 6h16v14H4zM4 10.5h16M8 3.5v4M16 3.5v4"],
  ["/catalogue", "Catalogue", "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3 20.5 20.5"],
] as const;
/** Ce qu'un visiteur peut ouvrir sans compte. */
const PUBLIC = new Set<string>(["/nouveautes", "/a-venir", "/catalogue"]);
const ACCOUNT = "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6";

/** Barre au pouce en bas sur téléphone, menu en haut ailleurs. */
export function Header({ guest = false }: { guest?: boolean }) {
  const path = usePathname();
  return (
    <>
      {!guest && <KeepOffline />}
      <header className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-4">
        <Link href={guest ? "/" : "/collection"} className="mr-auto font-display text-xl font-extrabold tracking-tight">My<span className="ml-px rounded-sm bg-next px-1 text-paper">Manga</span></Link>
        <nav className="fixed inset-x-0 bottom-0 z-10 grid auto-cols-fr grid-flow-col border-t border-line bg-paper/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:static md:flex md:gap-1 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          {TABS.filter(([href]) => !guest || PUBLIC.has(href)).map(([href, name, icon]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className="group flex min-h-16 flex-col items-center justify-center gap-1 text-xs text-soft max-[359px]:text-[10px] hover:text-ink aria-[current=page]:font-bold aria-[current=page]:text-ink md:min-h-11 md:flex-row md:gap-2 md:rounded-full md:px-2.5 md:text-sm lg:px-4 lg:text-base md:aria-[current=page]:bg-sheet">
              <span className={href === "/scan" ? "grid h-8 w-12 place-items-center rounded-full bg-next text-paper md:size-8" : "grid h-8 place-items-center group-aria-[current=page]:text-next"}>
                <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round] md:size-5"><path d={icon} /></svg>
              </span>
              {name}
            </Link>
          ))}
        </nav>
        {guest ? <Link className="button ml-2 shrink-0" href="/connexion">Se connecter</Link> : <><Bell /><Link href="/compte" aria-label="Compte" aria-current={path === "/compte" ? "page" : undefined} className="-mr-2 grid size-11 place-items-center rounded-full text-soft hover:text-ink aria-[current=page]:text-next">
          <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"><path d={ACCOUNT} /></svg>
        </Link></>}
      </header>
    </>
  );
}
