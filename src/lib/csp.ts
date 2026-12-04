// Content Security Policy for every page (sent by src/proxy.ts).
import { APP_PREFIXES } from "./routes.ts";
//
// The signed-in app and the sign-in pages (STRICT_PREFIXES) are rendered per request and get a fresh nonce: only
// Next's own scripts, which carry it, run ('strict-dynamic'). Their layouts force per-request rendering, since a
// cached page can't carry a nonce. Public marketing pages (home, product, docs, blog, alternatives, legal, about)
// may be built once and cached, so they allow the inline scripts Next writes into the page instead; they show no
// one's data and take no input, so this costs little there.
//
// One inline script of our own sets the light/dark class before paint (src/lib/theme-script.ts). The root layout
// doesn't read the nonce (that would make every page per-request), so the app's policy allows it by its hash.

/** sha256 of THEME_SCRIPT; src/lib/csp.test.ts fails if the script changes without this. */
export const THEME_SCRIPT_HASH = "sha256-vDuVE546sdW9alZEz4HvSwWLmIZ2WB6ypvKvQ2/mMvQ=";

/** Paths that get a per-request nonce: the app (src/lib/routes.ts APP_PREFIXES) plus sign-in, sign-up and recovery. */
export const STRICT_PREFIXES = [...APP_PREFIXES, "/login", "/signup", "/forgot-password", "/early-access", "/auth"] as const;

export const usesNonce = (path: string) => STRICT_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));

export function contentSecurityPolicy(opts: { nonce: string | null; supabaseUrl: string; dev: boolean }): string {
  const { nonce, supabaseUrl, dev } = opts;
  const scripts = nonce
    ? `'self' 'nonce-${nonce}' '${THEME_SCRIPT_HASH}' 'strict-dynamic'`
    : "'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    `script-src ${scripts}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseUrl} ${supabaseUrl.replace(/^http/, "ws")}`,
    // Sentry's error replay compresses recordings in a worker it starts from a blob.
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${supabaseUrl} https://accounts.google.com https://github.com https://x.com https://twitter.com https://api.x.com https://api.twitter.com https://*.dodopayments.com`,
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
