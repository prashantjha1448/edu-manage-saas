import type { MetadataRoute } from "next";
import { DATA_CONTENT } from "@/config/Data_content";

const ROUTES = [
  { path: "/", priority: 1, changeFrequency: "weekly" as const },
  { path: "/features", priority: 0.9, changeFrequency: "weekly" as const },
  { path: "/about", priority: 0.8, changeFrequency: "monthly" as const },
  { path: "/contact", priority: 0.9, changeFrequency: "monthly" as const },
  { path: "/privacy", priority: 0.5, changeFrequency: "yearly" as const },
  { path: "/terms", priority: 0.5, changeFrequency: "yearly" as const },
  { path: "/delete-account", priority: 0.5, changeFrequency: "yearly" as const },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = DATA_CONTENT.siteUrl;
  const lastModified = new Date("2026-12-06T00:00:00.000Z");

  return ROUTES.map((route) => {
    const hiPath = route.path === "/" ? "/hi" : `/hi${route.path}`;
    return {
      url: `${baseUrl}${route.path}`,
      lastModified,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates: {
        languages: {
          en: `${baseUrl}${route.path}`,
          hi: `${baseUrl}${hiPath}`,
        },
      },
    };
  });
}
