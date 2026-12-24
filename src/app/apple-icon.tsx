import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  const spine = (missing = false) => (
    <div style={{ width: 26, height: 108, display: "flex", background: missing ? "#d5e4e1" : "#1c2559", border: "3px solid #1c2559" }} />
  );
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", gap: 6, alignItems: "center", justifyContent: "center", background: "#d5e4e1" }}>
      {spine()}{spine()}{spine(true)}{spine()}
    </div>, size);
}
