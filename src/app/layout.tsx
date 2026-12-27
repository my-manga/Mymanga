import type { Metadata, Viewport } from "next";
import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import "./globals.css";

const display = Red_Hat_Display({ subsets: ["latin"], variable: "--font-titre" });
const text = Red_Hat_Text({ subsets: ["latin"], variable: "--font-texte" });

export const metadata: Metadata = {
  title: { default: "MyManga", template: "%s | MyManga" },
  description: "Ta collection de mangas et les tomes qui te manquent, au Québec.",
};
export const viewport: Viewport = { themeColor: "#15162b", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr-CA" className={`${display.variable} ${text.variable}`}>
      <body className="min-h-dvh pb-20 antialiased sm:pb-0">{children}</body>
    </html>
  );
}
