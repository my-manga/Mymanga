import { redirect } from "next/navigation";

export default async function Home({ searchParams }: { searchParams: Promise<{ code?: string | string[]; error?: string | string[] }> }) {
  const { code, error } = await searchParams;
  // Supabase renvoie ici si l'adresse de retour n'est pas dans sa liste permise.
  if (typeof code === "string") redirect(`/auth/callback?code=${encodeURIComponent(code)}`);
  redirect(error ? "/connexion?lien=expire" : "/collection");
}
