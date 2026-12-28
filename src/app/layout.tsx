import type { Metadata, Viewport } from "next";
import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import Link from "next/link";
import { KEEP_PROMPT } from "@/components/app-prompt";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const display = Red_Hat_Display({ subsets: ["latin"], variable: "--font-titre" });
const text = Red_Hat_Text({ subsets: ["latin"], variable: "--font-texte" });

const site = siteUrl();
const DESCRIPTION = "Suis ta collection de mangas en français, trouve les tomes qui te manquent et les nouveautés, au Québec.";

export const metadata: Metadata = {
  ...(site && { metadataBase: new URL(site) }),
  title: { default: "MyManga", template: "%s | MyManga" },
  description: DESCRIPTION,
  openGraph: { siteName: "MyManga", locale: "fr_CA", type: "website", description: DESCRIPTION },
  appleWebApp: { capable: true, title: "MyManga" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#15162b", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr-CA" className={`${display.variable} ${text.variable}`}>
      <body className="flex min-h-dvh flex-col pb-20 antialiased md:pb-0">
        <script dangerouslySetInnerHTML={{ __html: KEEP_PROMPT }} />
        <a href="#contenu" className="button fixed left-4 top-3 z-20 -translate-y-20 focus:translate-y-0">Aller au contenu</a>
        <div className="flex-1">{children}</div>
        <footer className="mx-auto w-full max-w-6xl px-4 py-6 text-sm text-soft">
          <nav aria-label="Pied de page" className="flex flex-wrap gap-x-6">
            <Link className="inline-flex min-h-11 items-center hover:text-ink hover:underline" href="/catalogue">Catalogue</Link>
            <Link className="inline-flex min-h-11 items-center hover:text-ink hover:underline" href="/nouveautes">Nouveautés</Link>
            <Link className="inline-flex min-h-11 items-center hover:text-ink hover:underline" href="/application">Application</Link>
            <Link className="inline-flex min-h-11 items-center hover:text-ink hover:underline" href="/confidentialite">Confidentialité</Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
