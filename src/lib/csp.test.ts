import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { THEME_SCRIPT } from "./theme-script.ts";
import { THEME_SCRIPT_HASH, contentSecurityPolicy, usesNonce } from "./csp.ts";

test("the theme script's hash is the one the policy allows", () => {
  assert.equal(`sha256-${createHash("sha256").update(THEME_SCRIPT).digest("base64")}`, THEME_SCRIPT_HASH);
});

test("app pages: nonce, theme hash and strict-dynamic; cached pages: no nonce", () => {
  const app = contentSecurityPolicy({ nonce: "abc", supabaseUrl: "https://x.supabase.co", dev: false });
  assert.match(app, /script-src 'self' 'nonce-abc' 'sha256-[^']+' 'strict-dynamic';/);
  assert.match(app, /connect-src 'self' https:\/\/x\.supabase\.co wss:\/\/x\.supabase\.co/);
  assert.match(app, /upgrade-insecure-requests/);
  const cached = contentSecurityPolicy({ nonce: null, supabaseUrl: "https://x.supabase.co", dev: false });
  assert.match(cached, /script-src 'self' 'unsafe-inline';/);
  assert.doesNotMatch(cached, /nonce|strict-dynamic/);
  for (const p of ["/overview", "/settings/billing", "/onboarding/x", "/login", "/signup/check-email", "/early-access", "/invite/t", "/oauth/authorize"]) assert.ok(usesNonce(p), p);
  for (const p of ["/", "/about", "/docs/mcp", "/blog", "/legal/terms", "/product/mcp", "/loginx"]) assert.ok(!usesNonce(p), p);
});
