import type { Metadata, Viewport } from "next";
import { Dela_Gothic_One, Zen_Kaku_Gothic_New } from "next/font/google";
import "./globals.css";

// Sans préchargement : ces polices japonaises sont découpées en dizaines de fichiers, le navigateur prend seulement ceux qu'il lui faut.
const dela = Dela_Gothic_One({ weight: "400", subsets: ["latin"], variable: "--font-dela", preload: false });
const zen = Zen_Kaku_Gothic_New({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-zen", preload: false });

export const metadata: Metadata = {
  title: { default: "MyManga", template: "%s | MyManga" },
  description: "Ta collection de mangas et les tomes qui te manquent, au Québec.",
};
export const viewport: Viewport = { themeColor: "#d5e4e1", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr-CA" className={`${dela.variable} ${zen.variable}`}>
      <body className="min-h-dvh pb-16 antialiased sm:pb-0">{children}</body>
    </html>
  );
}
