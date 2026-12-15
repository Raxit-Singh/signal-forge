// Anonymous visit counting for the public site (pure, for tests). The browser works out where a visit came from
// (src/components/traffic.tsx), the server checks it again and adds one to a daily total (src/app/api/hit). Nothing
// about the visitor is kept: no cookie, address, browser or id.

import { isPublicPath } from "./routes.ts";

export const TRAFFIC_EVENTS = ["visit", "view", "signup"] as const;
export type TrafficEvent = (typeof TRAFFIC_EVENTS)[number];
export interface Hit { event: TrafficEvent; path: string; source: string }

/** Referring sites under one name, so l.instagram.com and instagram.com count together. */
const SITES: Array<[RegExp, string]> = [
  [/(^|\.)instagram\.com$/, "instagram"],
  [/^(t\.co|(.+\.)?(twitter|x)\.com)$/, "x"],
  [/(^|\.)(facebook\.com|fb\.me)$/, "facebook"],
  [/^(lnkd\.in|(.+\.)?linkedin\.com)$/, "linkedin"],
  [/(^|\.)(reddit\.com|redd\.it)$/, "reddit"],
  [/^news\.ycombinator\.com$/, "hackernews"],
  [/(^|\.)producthunt\.com$/, "producthunt"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/^(chatgpt\.com|chat\.openai\.com)$/, "chatgpt"],
  [/^claude\.ai$/, "claude"],
  [/^(www\.)?google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
];

const tidy = (s: string) => s.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/**
 * Where a page load came from: a tag in the link (?ref= or ?utm_source=), else the referring site, else "direct".
 * null when the visitor was already on the site (a full page load between our own pages, not a new visit).
 */
export function sourceOf(i: { search: string; referrer: string; host: string }): string | null {
  const q = new URLSearchParams(i.search);
  const tag = tidy(q.get("ref") ?? q.get("utm_source") ?? "");
  if (tag) return tag;
  if (!i.referrer) return "direct";
  let host: string;
  try {
    host = new URL(i.referrer).hostname.toLowerCase();
  } catch {
    return "direct";
  }
  if (!host) return "direct";
  const bare = (h: string) => h.replace(/^www\./, "");
  if (bare(host) === bare(i.host.split(":")[0]!.toLowerCase())) return null;
  return SITES.find(([re]) => re.test(host))?.[1] ?? (tidy(bare(host)) || "direct");
}

/** The page to count, or null for pages that aren't part of the public site (sign-in, the app). */
export function countedPath(path: string): string | null {
  const p = path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (!/^\/[a-z0-9/_-]{0,119}$/.test(p) || !isPublicPath(p)) return null;
  return /^\/(login|auth|start|early-access|forgot-password|signup\/.+)(\/|$)/.test(p) ? null : p;
}

/** A hit as it may be stored, or null. Never trusts the browser. */
export function parseHit(body: unknown): Hit | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const event = TRAFFIC_EVENTS.find((e) => e === b.event);
  const path = typeof b.path === "string" ? countedPath(b.path) : null;
  const source = typeof b.source === "string" ? tidy(b.source) : "";
  return event && path && source ? { event, path, source } : null;
}

export const isBot = (userAgent: string | null) =>
  !userAgent || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|wget|python|monitor/i.test(userAgent);
