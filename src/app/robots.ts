import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const site = siteUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/compte", "/collection", "/achats", "/envies", "/alertes", "/suggestions", "/lecture", "/prets", "/scan", "/a-venir", "/desabonnement"] },
    ...(site && { sitemap: `${site}/sitemap.xml` }),
  };
}
