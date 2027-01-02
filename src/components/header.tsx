"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { scanFirst } from "@/app/actions";
import { Bell } from "./bell";
import { Icon, type IconName } from "./icon";
import { Logo } from "./logo";
import { KeepOffline } from "./offline";

const TABS: readonly (readonly [string, string, IconName])[] = [
  ["/collection", "Collection", "collection"],
  ["/nouveautes", "Nouveautés", "star"],
  ["/scan", "Scanner", "scan"],
  ["/a-venir", "À venir", "calendar"],
  ["/catalogue", "Catalogue", "search"],
];
const PAGES = [["/catalogue", "Catalogue"], ["/nouveautes", "Nouveautés"], ["/a-venir", "À venir"]] as const;
const BAR = "fixed inset-x-0 bottom-0 z-10 grid auto-cols-fr grid-flow-col rounded-t-2xl border-t border-line bg-sheet px-1 pb-[env(safe-area-inset-bottom)]";
const TAB = "group flex min-h-16 w-full cursor-pointer flex-col items-center justify-center gap-1 text-xs text-soft max-[359px]:text-[10px] hover:text-ink aria-[current=page]:font-bold aria-[current=page]:text-ink";
const SPOT = "grid h-8 w-12 place-items-center rounded-lg group-aria-[current=page]:text-next";
const SCAN = "grid h-8 w-12 place-items-center rounded-lg bg-next text-paper";

/** Sans compte : les pages publiques, et un menu sur téléphone. Collection et Scanner passent par la connexion. */
function GuestHeader({ path }: { path: string }) {
  const here = (href: string) => (path === href ? "page" as const : undefined);
  return (
    <>
      <header className="relative z-20 mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:py-5">
        <Logo className="mr-auto" />
        <nav aria-label="Menu" className="hidden items-center gap-1 md:flex">
          {PAGES.map(([href, name]) => <Link key={href} href={href} aria-current={here(href)} className="inline-flex min-h-11 items-center rounded-xl px-4 font-bold hover:bg-sheet aria-[current=page]:bg-sheet aria-[current=page]:text-next">{name}</Link>)}
          <Link href="/connexion" className="ml-3 inline-flex min-h-11 items-center rounded-xl border-2 border-ink px-5 font-bold hover:bg-ink hover:text-paper">Se connecter</Link>
        </nav>
        {/* La clé referme le menu quand on change de page. */}
        <details key={path} className="group md:hidden">
          <summary aria-label="Menu" className="-mr-2 grid size-11 cursor-pointer list-none place-items-center rounded-xl group-open:bg-sheet [&::-webkit-details-marker]:hidden"><Icon name="menu" className="size-7" /></summary>
          <nav aria-label="Menu" className="panel absolute inset-x-4 top-full grid p-2 shadow-2xl">
            {[...PAGES, ["/populaires", "Séries populaires"] as const, ["/connexion", "Se connecter"] as const].map(([href, name]) => (
              <Link key={href} href={href} aria-current={here(href)} className="flex min-h-12 items-center rounded-xl px-4 text-lg font-bold last:text-next hover:bg-line aria-[current=page]:bg-line">{name}</Link>
            ))}
          </nav>
        </details>
      </header>
      <nav aria-label="Raccourcis" className={`${BAR} md:hidden`}>
        <Link href="/collection" className={TAB}><span className={SPOT}><Icon name="collection" /></span>Collection</Link>
        <Link href="/catalogue" aria-current={here("/catalogue")} className={TAB}><span className={SPOT}><Icon name="search" /></span>Chercher</Link>
        <form action={scanFirst}><button className={TAB}><span className={SCAN}><Icon name="scan" /></span>Scanner</button></form>
        <Link href="/a-venir" aria-current={here("/a-venir")} className={TAB}><span className={SPOT}><Icon name="calendar" /></span>Sorties</Link>
      </nav>
    </>
  );
}

/** Barre au pouce en bas sur téléphone, menu en haut ailleurs. */
export function Header({ guest = false }: { guest?: boolean }) {
  const path = usePathname();
  if (guest) return <GuestHeader path={path} />;
  return (
    <>
      <KeepOffline />
      <header className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-3 sm:py-5">
        <Logo href="/collection" className="mr-auto md:max-lg:text-xl" />
        <nav aria-label="Menu" className={`${BAR} md:static md:flex md:gap-0.5 md:rounded-none md:border-0 md:bg-transparent md:p-0`}>
          {TABS.map(([href, name, icon]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={`${TAB} md:min-h-11 md:w-auto md:rounded-xl md:px-2 md:text-sm md:font-bold md:text-ink lg:px-3.5 lg:text-base md:hover:bg-sheet md:aria-[current=page]:bg-sheet md:aria-[current=page]:text-next`}>
              <span className={`md:hidden ${href === "/scan" ? SCAN : SPOT}`}><Icon name={icon} /></span>
              {name}
            </Link>
          ))}
        </nav>
        <Bell />
        <Link href="/compte" aria-label="Compte" aria-current={path === "/compte" ? "page" : undefined} className="-mr-2 grid size-11 place-items-center rounded-xl text-soft hover:text-ink aria-[current=page]:text-next"><Icon name="account" /></Link>
      </header>
    </>
  );
}
