"use client";

import posthog from "posthog-js";

export const ANALYTICS_CONSENT_KEY = "kr_analytics_consent";
export const ANALYTICS_PREFERENCES_EVENT = "kr_analytics_preferences";
export const analyticsConfigured = Boolean(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN && process.env.NEXT_PUBLIC_POSTHOG_HOST);
let initialized = false;
let currentUserId: string | null = null;

export function hasAnalyticsConsent() {
  try { return navigator.doNotTrack !== "1" && localStorage.getItem(ANALYTICS_CONSENT_KEY) === "yes"; }
  catch { return false; }
}

export function initializeAnalytics() {
  if (initialized || !analyticsConfigured || !hasAnalyticsConsent()) return;
  posthog.init(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN!, {
    api_host: "/ingest",
    ui_host: process.env.NEXT_PUBLIC_POSTHOG_HOST!.replace(".i.posthog.com", ".posthog.com"),
    defaults: "2026-08-30",
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_exceptions: false,
    capture_performance: false,
    capture_heatmaps: false,
    disable_session_recording: true,
    disable_surveys: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    respect_dnt: true,
    before_send: (event) => {
      if (!event || !hasAnalyticsConsent()) return null;
      for (const key of Object.keys(event.properties ?? {})) {
        if (/url|referrer/i.test(key) && typeof event.properties[key] === "string") {
          try {
            const url = new URL(event.properties[key]);
            event.properties[key] = /referrer/i.test(key) ? url.origin : url.origin + url.pathname;
          } catch { delete event.properties[key]; }
        }
      }
      // No marketing attribution parameters, form fields, or person properties.
      delete event.$set;
      delete event.$set_once;
      return event;
    },
  });
  if (process.env.NODE_ENV === "development") posthog.debug();
  initialized = true;
  if (currentUserId) posthog.identify(currentUserId);
}

export function setAnalyticsConsent(allowed: boolean) {
  try { localStorage.setItem(ANALYTICS_CONSENT_KEY, allowed ? "yes" : "no"); } catch { /* Storage can be blocked. */ }
  if (allowed) { initializeAnalytics(); if (initialized) posthog.opt_in_capturing(); }
  else if (initialized) { posthog.opt_out_capturing(); posthog.reset(); initialized = false; }
}

export function identifyAnalyticsUser(userId: string | null) {
  currentUserId = userId;
  if (!initialized || !hasAnalyticsConsent()) return;
  if (userId) posthog.identify(userId);
  else posthog.reset();
}

export type FunnelEvent = "trial_offer_opened" | "sign_in_started" | "sign_in_completed" | "sign_in_failed" |
  "ai_analysis_started" | "ai_analysis_failed" | "upgrade_opened" | "checkout_started" | "checkout_failed" | "checkout_returned";
export function trackFunnel(event: FunnelEvent, properties: Record<string, string | number | boolean> = {}) {
  if (!analyticsConfigured || !hasAnalyticsConsent()) return;
  try { initializeAnalytics(); posthog.capture(event, { ...properties, product: "koululounaslaskuri", environment: window.location.hostname === "localhost" ? "development" : "production" }); }
  catch { /* Analytics must never interrupt the calculator. */ }
}

export function trackPageview() {
  if (!analyticsConfigured || !hasAnalyticsConsent()) return;
  try {
    initializeAnalytics();
    posthog.capture("$pageview", { $current_url: window.location.origin + window.location.pathname, product: "koululounaslaskuri", environment: window.location.hostname === "localhost" ? "development" : "production" });
  } catch { /* Noncritical. */ }
}

export function analyticsHeaders(): Record<string, string> {
  if (!initialized || !hasAnalyticsConsent()) return {};
  return { "X-Analytics-Consent": "yes", "X-POSTHOG-SESSION-ID": posthog.get_session_id() };
}
