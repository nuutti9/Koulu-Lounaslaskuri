"use client";
import { ANALYTICS_PREFERENCES_EVENT } from "@/lib/analytics";
export default function AnalyticsPreferences() {
  return <button className="text-link" onClick={() => window.dispatchEvent(new Event(ANALYTICS_PREFERENCES_EVENT))}>Muuta analytiikkavalintaa</button>;
}
