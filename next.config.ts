import type { NextConfig } from "next";
import { SCHOOLS } from "./src/lib/schools";
import { getSchoolPath, getSchoolSlug } from "./src/lib/school-url";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  skipTrailingSlashRedirect: true,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
      ],
    }];
  },
  turbopack: {
    root: process.cwd(),
  },
  outputFileTracingRoot: process.cwd(),
  async redirects() {
    return SCHOOLS.filter((school) => school.id !== getSchoolSlug(school)).map(
      (school) => ({
        source: `/koulu/${school.id}`,
        destination: getSchoolPath(school),
        permanent: true,
      }),
    );
  },
};

export default nextConfig;
