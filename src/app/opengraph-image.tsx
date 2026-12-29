import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "MyManga, ta collection de mangas en français, au Québec";

export default async function Image() {
  const reader = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/icones/512.png"))).toString("base64")}`;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 64, background: "#15162b", color: "#f6f4ee", padding: 70 }}>
      <img src={reader} alt="" width={420} height={420} />
      <div style={{ display: "flex", flexDirection: "column", gap: 36, flex: 1 }}>
        <div style={{ display: "flex", fontSize: 92, alignItems: "center" }}>My<span style={{ background: "#ffd23f", color: "#15162b", borderRadius: 14, padding: "0 18px", marginLeft: 6 }}>Manga</span></div>
        <div style={{ display: "flex", fontSize: 42 }}>Ta collection de mangas en français, au Québec</div>
      </div>
    </div>, size);
}
