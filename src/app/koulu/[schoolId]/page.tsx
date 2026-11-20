import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { SCHOOLS } from "@/lib/schools";
import { getSchoolPath, getSchoolSlug } from "@/lib/school-url";
import {
  getSchoolDescription,
  getSchoolSeoName,
  SITE_URL,
} from "@/lib/site";
import { getCachedSchoolMenu } from "@/lib/cached-menu";
import MenuViewer, { type MenuDay } from "@/components/MenuViewer";

export const revalidate = 1800;

type Props = {
  params: Promise<{ schoolId: string }>;
};

export async function generateStaticParams() {
  // Render schools on demand; avoid 151 upstream menu requests at build time.
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { schoolId } = await params;
  const school =
    SCHOOLS.find((candidate) => getSchoolSlug(candidate) === schoolId) ??
    SCHOOLS.find((candidate) => candidate.id === schoolId);

  if (!school) {
    return {
      title: "Koulu ei löydy - Koululounaslaskuri",
    };
  }

  const cleanName = getSchoolSeoName(school.name);
  const description = getSchoolDescription(cleanName);
  const schoolPath = getSchoolPath(school);

  return {
    title: `${cleanName} ruokalista ja kouluruoka`,
    description,
    alternates: {
      canonical: schoolPath,
    },
    openGraph: {
      title: `${cleanName} ruokalista ja kouluruoka`,
      description,
      type: "website",
      url: schoolPath,
      images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Koululounaslaskuri" }],
    },
  };
}

export default async function SchoolPage({ params }: Props) {
  const { schoolId } = await params;
  const school =
    SCHOOLS.find((candidate) => getSchoolSlug(candidate) === schoolId) ??
    SCHOOLS.find((candidate) => candidate.id === schoolId);

  if (!school) {
    notFound();
  }

  const schoolPath = getSchoolPath(school);
  if (schoolId !== getSchoolSlug(school)) {
    permanentRedirect(schoolPath);
  }

  let initialMenu: MenuDay[] | undefined;
  try { initialMenu = await getCachedSchoolMenu(school.id) as MenuDay[]; }
  catch { console.error("Initial menu unavailable", { schoolId: school.id }); }

  const cleanName = getSchoolSeoName(school.name);
  const description = getSchoolDescription(cleanName);
  const pageUrl = `${SITE_URL}${schoolPath}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: `${cleanName} ruokalista ja kouluruoka`,
    description,
    url: pageUrl,
    inLanguage: "fi",
    isPartOf: {
      "@type": "WebSite",
      name: "Koululounaslaskuri",
      url: SITE_URL,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <MenuViewer
        key={school.id}
        schoolId={school.id}
        schoolName={school.name}
        initialMenu={initialMenu}
      />
    </>
  );
}
