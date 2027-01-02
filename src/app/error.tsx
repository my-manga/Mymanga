"use client";

import { Logo } from "@/components/logo";
import { PageTitle } from "@/components/tomo";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="contenu" className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <Logo />
      <PageTitle tomo="erreur"><h1 className="title leading-tight">La page n&apos;a pas pu charger</h1></PageTitle>
      <p>Tes tomes déjà enregistrés ne sont pas touchés. Vérifie ta connexion, puis réessaie.</p>
      <button className="button" onClick={reset}>Réessayer</button>
    </main>
  );
}
