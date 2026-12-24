import Link from "next/link";

export function Header() {
  return (
    <header className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-4">
      <Link href="/collection" className="font-display text-xl">MyManga</Link>
      <nav className="flex flex-1 gap-5">
        <Link className="inline-flex min-h-11 items-center underline-offset-4 hover:underline" href="/collection">Collection</Link>
        <Link className="inline-flex min-h-11 items-center underline-offset-4 hover:underline" href="/catalogue">Catalogue</Link>
      </nav>
    </header>
  );
}
