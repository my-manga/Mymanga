import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "MyManga, ta collection de mangas en français, au Québec";

const BOOKS = ["#8f4030", "#2d6257", "#28527a", "", "#543a85", "#ffd23f"];

export default function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#15162b", color: "#f6f4ee", padding: 80 }}>
      <div style={{ display: "flex", fontSize: 92, alignItems: "center" }}>My<span style={{ background: "#ffd23f", color: "#15162b", borderRadius: 14, padding: "0 18px", marginLeft: 6 }}>Manga</span></div>
      <div style={{ display: "flex", gap: 24 }}>
        {BOOKS.map((color, i) => <div key={i} style={{ width: 120, height: 180, display: "flex", borderRadius: 10, background: color || "#22244a", border: `5px ${color ? "solid" : "dashed"} ${color || "#b3b5d6"}` }} />)}
      </div>
      <div style={{ display: "flex", fontSize: 42 }}>Ta collection de mangas en français, au Québec</div>
    </div>, size);
}
