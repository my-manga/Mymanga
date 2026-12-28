import type { MetadataRoute } from "next";

const shortcut = (name: string, url: string, icon: string) => ({ name, url, icons: [{ src: `/icones/${icon}.png`, sizes: "96x96", type: "image/png" }] });

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/collection", name: "MyManga", short_name: "MyManga", lang: "fr-CA", start_url: "/collection", scope: "/", display: "standalone",
    description: "Ta collection de mangas en français, au Québec.", categories: ["books", "entertainment"],
    background_color: "#15162b", theme_color: "#15162b",
    icons: [
      { src: "/icones/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/512.png", sizes: "512x512", type: "image/png" },
      // Android découpe celle-ci en rond ou en carré arrondi.
      { src: "/icones/decoupe.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      shortcut("Scanner", "/scan", "scanner"), shortcut("Ma collection", "/collection", "collection"),
      shortcut("À acheter", "/achats", "achats"), shortcut("Alertes", "/alertes", "alertes"),
    ],
  };
}
