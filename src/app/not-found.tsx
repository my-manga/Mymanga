import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <main id="contenu" className="mx-auto max-w-lg space-y-4 px-4 py-20">
      <h1 className="subtitle text-2xl">Cette page n&apos;existe pas</h1>
      <Link className="button" href="/">Retour à l&apos;accueil</Link>
    </main>
  );
}
