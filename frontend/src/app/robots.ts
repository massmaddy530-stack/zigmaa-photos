import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/login", "/privacy", "/terms", "/refund", "/contact"],
        disallow: ["/dashboard", "/admin", "/api/"],
      },
    ],
    sitemap: "https://zigmaamoments.com/sitemap.xml",
  };
}
