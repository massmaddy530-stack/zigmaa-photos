import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://zigmaamoments.com";
  const now = new Date();
  return [
    { url: `${base}/login`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    { url: `${base}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/refund`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];
}
