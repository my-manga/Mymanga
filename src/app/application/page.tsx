import type { Metadata } from "next";
import { InstallGuide } from "@/components/app";
import { Header } from "@/components/header";
import { viewer } from "@/lib/supabase/server";
import { Tomo } from "@/components/tomo";

export const metadata: Metadata = { title: "L'application", description: "Installe MyManga sur ton iPhone, ton Android ou ton ordinateur, gratuitement et sans magasin d'applications.", alternates: { canonical: "/application" } };

export default async function AppPage() {
  const { userId } = await viewer();
  return (
    <>
      <Header guest={!userId} />
      <main id="contenu" className="mx-auto max-w-xl space-y-6 px-4 pb-16">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- petite image déjà à la bonne taille */}
          <img src="/icones/192.png" alt="" width={88} height={88} className="size-16 shrink-0 sm:size-22" />
          <h1 className="title min-w-0 flex-1 leading-tight">MyManga sur ton téléphone</h1>
          <Tomo page="application" className="size-24 self-end max-[380px]:size-20 sm:size-32" />
        </div>
        <p className="text-lg">Gratuit, sans magasin d&apos;applications. Tu l&apos;ouvres par son icône, en plein écran, et ta collection reste consultable sans réseau.</p>
        <InstallGuide />
      </main>
    </>
  );
}
