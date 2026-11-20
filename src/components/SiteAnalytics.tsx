"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ANALYTICS_CONSENT_KEY, ANALYTICS_PREFERENCES_EVENT, analyticsConfigured, setAnalyticsConsent, trackPageview } from "@/lib/analytics";

export default function SiteAnalytics() {
  const pathname = usePathname();
  const [showChoice, setShowChoice] = useState(false);
  useEffect(() => {
    if (!analyticsConfigured) return;
    const open = () => setShowChoice(true);
    const frame = requestAnimationFrame(() => {
      try { setShowChoice(!localStorage.getItem(ANALYTICS_CONSENT_KEY) && navigator.doNotTrack !== "1"); } catch { /* No persistence. */ }
    });
    window.addEventListener(ANALYTICS_PREFERENCES_EVENT, open);
    return () => { cancelAnimationFrame(frame); window.removeEventListener(ANALYTICS_PREFERENCES_EVENT, open); };
  }, []);
  useEffect(() => { trackPageview(); }, [pathname]);
  if (!showChoice) return null;
  const choose = (allow: boolean) => { setAnalyticsConsent(allow); setShowChoice(false); if (allow) trackPageview(); };
  return (
    <aside className="analytics-choice" aria-label="Analytiikan valinta">
      <strong>Autatko kehittämään laskuria?</strong>
      <p>Sallitko käyttöanalytiikan? Emme lähetä ruokakuvia, aterioiden kuvauksia tai sähköpostiosoitteita analytiikkaan. <Link href="/tietosuoja">Tietosuoja</Link></p>
      <div><button onClick={() => choose(false)}>Ei kiitos</button><button onClick={() => choose(true)}>Salli</button></div>
    </aside>
  );
}
