import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <main id="contenu" className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <Logo />
      <PageTitle tomo="introuvable"><h1 className="title leading-tight">Cette page n&apos;existe pas</h1></PageTitle>
      <Link className="button" href="/">Retour à l&apos;accueil</Link>
    </main>
  );
}
