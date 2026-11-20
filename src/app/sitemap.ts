import type { MetadataRoute } from "next";
import { SCHOOLS } from "@/lib/schools";
import { getSchoolPath } from "@/lib/school-url";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const schoolUrls: MetadataRoute.Sitemap = SCHOOLS.map((school) => ({
    url: `${SITE_URL}${getSchoolPath(school)}`,
    changeFrequency: "daily",
    priority: 0.8,
  }));

  return [
    {
      url: SITE_URL,
      changeFrequency: "weekly",
      priority: 1,
    },
    { url: `${SITE_URL}/tietoa`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/tietosuoja`, changeFrequency: "yearly", priority: 0.2 },
    ...schoolUrls,
  ];
}
