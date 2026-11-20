import { analyticsConfigured, initializeAnalytics } from "@/lib/analytics";

try {
  if (!analyticsConfigured && process.env.NODE_ENV !== "production") {
    console.error("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN or NEXT_PUBLIC_POSTHOG_HOST variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once configured");
  }
  initializeAnalytics();
} catch { /* Optional analytics must not prevent app startup. */ }
