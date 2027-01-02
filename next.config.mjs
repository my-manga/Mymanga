/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  redirects: async () => [{ source: "/sorties", destination: "/a-venir", permanent: true }],
  headers: async () => [
  // Le nom du fichier change avec l'image.
  { source: "/couvertures/:dir(p|g)/:file", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
  {
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    ],
  }],
};

export default nextConfig;
