import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MyManga", short_name: "MyManga", lang: "fr-CA", start_url: "/collection", display: "standalone",
    background_color: "#15162b", theme_color: "#15162b",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
