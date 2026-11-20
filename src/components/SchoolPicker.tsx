"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSchoolPath } from "@/lib/school-url";

type School = { id: string; name: string };

type Props = {
  schools: School[];
};

export default function SchoolPicker({ schools }: Props) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("valitse")) return;

    let savedSchoolId: string | null = null;
    try { savedSchoolId = localStorage.getItem("kr_school_id"); } catch { /* School selection works without storage. */ }
    const savedSchool = schools.find((school) => school.id === savedSchoolId);
    if (savedSchool) {
      // Keep OAuth codes and checkout results when returning to a saved school.
      router.replace(`${getSchoolPath(savedSchool)}${window.location.search}${window.location.hash}`);
    }
  }, [router, schools]);

  const query = searchQuery.toLowerCase();
  const filtered = query
    ? schools.filter((s) => s.name.toLowerCase().includes(query))
    : schools;

  return (
    <div id="welcome-screen" style={{ display: "flex" }}>
      <h1 style={{ marginBottom: 15, textAlign: "center" }}>Koululounaslaskuri</h1>
      <p style={{ color: "var(--text-dim)", marginBottom: 35, textAlign: "center", fontSize: 16, maxWidth: 300 }}>
        Katso koulusi ruokalista ja arvioi lounaan kalorit ja makrot. Valitse koulu aloittaaksesi.
      </p>
      <div style={{ width: "100%", maxWidth: 320 }}>
        <input
          type="text"
          className="school-search-input"
          aria-label="Hae koulua"
          placeholder="Hae koulua..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <nav className="custom-school-list" aria-label="Koulujen lista">
          {filtered.map((s) => (
            <Link
              key={s.id}
              href={getSchoolPath(s)}
              className="custom-school-item"
              prefetch={false}
              onClick={() => { try { localStorage.setItem("kr_school_id", s.id); } catch { /* Optional preference. */ } }}
            >
              {s.name}
            </Link>
          ))}
        </nav>
      </div>
      <p className="site-links"><Link href="/tietoa">Tietoa ja Pro</Link> · <Link href="/tietosuoja">Tietosuoja</Link></p>
      <div style={{ marginTop: 30, textAlign: "center", fontSize: 14, color: "var(--text-dim)" }}>
        Eikö kouluasi ole listalla tai onko sinulla jotain muuta kysyttävää?<br />
        <a href="mailto:Koululounaslaskuri@gmail.com" style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 600, display: "inline-block", marginTop: 8 }}>
          Ota yhteyttä
        </a>
      </div>
    </div>
  );
}
