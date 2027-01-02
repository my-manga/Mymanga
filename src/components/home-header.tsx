import Link from "next/link";
import { scanFirst } from "@/app/actions";
import { Icon } from "./icon";

const PAGES = [["/catalogue", "Catalogue"], ["/nouveautes", "Nouveautés"], ["/a-venir", "À venir"]] as const;
const TAB = "flex min-h-16 w-full cursor-pointer flex-col items-center justify-center gap-1 text-xs text-soft hover:text-ink";
const SPOT = "grid h-8 w-12 place-items-center rounded-lg";

/** En-tête de l'accueil public, aux couleurs du Plan C. Les autres pages gardent le leur tant qu'il n'est pas approuvé. */
export function HomeHeader() {
  return (
    <>
      <header className="relative z-20 mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:py-5">
        <Link href="/" className="mr-auto inline-flex items-center gap-2.5 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
          {/* eslint-disable-next-line @next/next/no-img-element -- dessin vectoriel */}
          <img src="/marque/logo.svg" alt="" width={48} height={48} className="size-10 sm:size-12" />
          <span>My<span className="text-next">Manga</span></span>
        </Link>
        <nav aria-label="Menu" className="hidden items-center gap-1 md:flex">
          {PAGES.map(([href, name]) => <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-full px-4 font-bold hover:bg-sheet">{name}</Link>)}
          <Link href="/connexion" className="ml-3 inline-flex min-h-11 items-center rounded-xl border-2 border-ink px-5 font-bold hover:bg-ink hover:text-paper">Se connecter</Link>
        </nav>
        <details className="group md:hidden">
          <summary aria-label="Menu" className="-mr-2 grid size-11 cursor-pointer list-none place-items-center rounded-xl group-open:bg-sheet [&::-webkit-details-marker]:hidden"><Icon name="menu" className="size-7" /></summary>
          <nav aria-label="Menu" className="panel absolute inset-x-4 top-full grid p-2 shadow-2xl">
            {[...PAGES, ["/populaires", "Séries populaires"], ["/connexion", "Se connecter"]].map(([href, name]) => (
              <Link key={href} href={href!} className="flex min-h-12 items-center rounded-xl px-4 text-lg font-bold last:text-next hover:bg-line">{name}</Link>
            ))}
          </nav>
        </details>
      </header>
      <nav aria-label="Raccourcis" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 rounded-t-2xl border-t border-line bg-sheet px-1 pb-[env(safe-area-inset-bottom)] md:hidden">
        <Link href="/collection" className={TAB}><span className={SPOT}><Icon name="collection" /></span>Collection</Link>
        <Link href="/catalogue" className={TAB}><span className={SPOT}><Icon name="search" /></span>Chercher</Link>
        <form action={scanFirst}><button className={TAB}><span className={`${SPOT} bg-next text-paper`}><Icon name="scan" /></span>Scanner</button></form>
        <Link href="/a-venir" className={TAB}><span className={SPOT}><Icon name="calendar" /></span>Sorties</Link>
      </nav>
    </>
  );
}
