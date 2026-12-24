import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-20">
      <h1 className="font-display text-2xl">Cette page n&apos;existe pas</h1>
      <Link className="button" href="/collection">Retour à ma collection</Link>
    </main>
  );
}
