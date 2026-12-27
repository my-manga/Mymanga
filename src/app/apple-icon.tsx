import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  const book = (color: string, missing = false) => (
    <div style={{ width: 36, height: 80, display: "flex", borderRadius: 5, background: missing ? "transparent" : color, border: `4px ${missing ? "dashed" : "solid"} ${color}` }} />
  );
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", gap: 10, alignItems: "center", justifyContent: "center", background: "#15162b" }}>
      {book("#f6f4ee")}{book("#ffd23f")}{book("#b3b5d6", true)}
    </div>, size);
}
