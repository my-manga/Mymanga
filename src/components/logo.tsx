import Link from "next/link";

/** Logo et nom. Le dessin est dans public/marque/logo.svg, les icônes de l'application en sont tirées. */
export const Logo = ({ href = "/", className = "" }: { href?: string; className?: string }) => (
  <Link href={href} className={`inline-flex min-h-11 items-center gap-2.5 self-start font-display text-2xl font-extrabold tracking-tight ${className}`}>
    {/* eslint-disable-next-line @next/next/no-img-element -- dessin vectoriel */}
    <img src="/marque/logo.svg" alt="" width={44} height={44} className="size-10 shrink-0 lg:size-11" />
    <span>My<span className="text-next">Manga</span></span>
  </Link>
);
