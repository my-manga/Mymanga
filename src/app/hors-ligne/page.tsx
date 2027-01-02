import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { PageTitle } from "@/components/tomo";

export const metadata: Metadata = { title: "Pas de réseau" };

export default function OfflinePage() {
  return (
    <main id="contenu" className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <Logo />
      <PageTitle tomo="hors-ligne"><h1 className="title leading-tight">Pas de réseau</h1></PageTitle>
      <p>Cette page n&apos;a pas de copie sur ton appareil. Ta collection et ta liste d&apos;achats, oui, si tu les as déjà ouvertes ici.</p>
      {/* Liens simples : sans réseau, seule une vraie navigation passe par la copie. */}
      <p className="flex flex-wrap gap-2"><a className="button" href="/collection">Ma collection</a><a className="button-quiet" href="/achats">À acheter</a></p>
    </main>
  );
}
