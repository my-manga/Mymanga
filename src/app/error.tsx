"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="contenu" className="mx-auto max-w-lg space-y-4 px-4 py-20">
      <h1 className="subtitle text-2xl">La page n&apos;a pas pu charger</h1>
      <p>Tes tomes déjà enregistrés ne sont pas touchés. Vérifie ta connexion, puis réessaie.</p>
      <button className="button" onClick={reset}>Réessayer</button>
    </main>
  );
}
