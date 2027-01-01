import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const site = siteUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/compte", "/collection", "/achats", "/commandes", "/envies", "/alertes", "/suggestions", "/lecture", "/prets", "/scan", "/desabonnement"] },
    ...(site && { sitemap: `${site}/sitemap.xml` }),
  };
}
