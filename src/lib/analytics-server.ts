import { PostHog } from "posthog-node";

let client: PostHog | undefined;
export async function captureServerEvent(userId: string, event: string, properties: Record<string, string | number | boolean> = {}) {
  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!token || !host) return;
  try {
    client ??= new PostHog(token, { host, flushAt: 1, flushInterval: 0, requestTimeout: 1500, fetchRetryCount: 0, disableGeoip: true });
    client.capture({ distinctId: userId, event, properties: { ...properties, product: "koululounaslaskuri", environment: process.env.VERCEL_ENV === "production" ? "production" : "development" } });
    await client.flush();
  } catch { /* Payment and analysis must succeed even if analytics is unavailable. */ }
}
