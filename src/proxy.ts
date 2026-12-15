import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CONSENT_COOKIE, parseConsent, withConsent } from "@/lib/consent";
import { hasEarlyAccess } from "@/lib/early-access";
import { contentSecurityPolicy, usesNonce } from "@/lib/csp";
import { apiNotFound, isApiPath, isAppPath, isPublicPath, notFoundMarkdown, prefersMarkdown } from "@/lib/routes";

// Next.js 16 "proxy" (formerly middleware). Refreshes the Supabase session
// cookie on every request and keeps signed-out users out of app routes.
// Authorization is NOT decided here: every page and action re-checks the user
// and workspace membership on the server, and RLS enforces it again in Postgres.

// Design samples: sample data only, and the page returns 404 in production.
const PROTOTYPES = process.env.NODE_ENV !== "production";

export async function proxy(request: NextRequest) {
  // The production deployment's old *.vercel.app address sends visitors to heardex.com (previews keep their own).
  const host = request.headers.get("host") ?? "";
  if (process.env.VERCEL_ENV === "production" && host.endsWith(".vercel.app")) {
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, "https://www.heardex.com");
    return NextResponse.redirect(url, 308);
  }

  // Classify the decoded path, as the router resolves it: /%6Fnboarding must count as /onboarding.
  let path: string;
  try {
    path = decodeURIComponent(request.nextUrl.pathname);
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }
  const isPublic = isPublicPath(path, { prototypes: PROTOTYPES });
  const isApp = isAppPath(path);
  const markdown = !isApiPath(path) && prefersMarkdown(request.headers.get("accept"));

  // Paths that don't exist get a real 404, not a sign-in redirect. Unknown API paths reach the API's JSON 404
  // (src/app/api/[...path]); agents asking for Markdown get a Markdown 404 here; browsers get the not-found page.
  if (!isPublic && !isApp) {
    if (markdown) {
      return new NextResponse(notFoundMarkdown(path, request.nextUrl.origin), {
        status: 404,
        headers: { "content-type": "text/markdown; charset=utf-8", vary: "Accept", "cache-control": "no-store" },
      });
    }
    if (path === "/api") return NextResponse.json(apiNotFound(path, request.nextUrl.origin), { status: 404, headers: { "cache-control": "no-store" } });
  }

  // The home page in Markdown, for agents (the same text as /llms.txt).
  if (path === "/" && markdown) {
    const url = request.nextUrl.clone();
    url.pathname = "/index.md";
    return NextResponse.rewrite(url);
  }

  // The app and sign-in pages get a fresh nonce; public pages, which may be cached, can't carry one (src/lib/csp.ts).
  const nonce = usesNonce(path) ? Buffer.from(crypto.randomUUID()).toString("base64") : null;
  const csp = contentSecurityPolicy({ nonce, supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", dev: process.env.NODE_ENV === "development" });
  // Next reads the nonce from the request's CSP header and applies it to its scripts.
  const requestHeaders = new Headers(request.headers);
  if (nonce) {
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", csp);
  }
  const next = () => NextResponse.next({ request: { headers: requestHeaders } });
  let response = next();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          requestHeaders.set("cookie", request.cookies.toString());
          response = next();
          // Kept past this browser session only if the visitor accepted all cookies (the cookie banner).
          const consent = parseConsent(request.cookies.get(CONSENT_COOKIE)?.value);
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, withConsent(options, consent));
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims(): it must refresh the session.
  // getClaims() checks the token's signature locally against the project's public signing keys (ES256), so this
  // runs on every request without a round trip to Supabase Auth. Pages and actions still confirm with getUser().
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const user = claims?.sub ? { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null } : null;

  if (!user && isApp) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  // Private testing: signed-in people not on EARLY_ACCESS_EMAILS can't reach the
  // app, onboarding or invitations (pages and the actions posted to them).
  if (user && isApp && !hasEarlyAccess(user.email)) {
    const url = request.nextUrl.clone();
    url.pathname = "/early-access";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (user && (path === "/login" || path === "/signup")) {
    const url = request.nextUrl.clone();
    url.pathname = "/overview";
    url.search = "";
    return NextResponse.redirect(url);
  }

  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // Skip static assets and the scheduler endpoint (authenticated by its own secret).
    // Also skipped: the MCP server, OAuth endpoints and discovery documents (bearer-token or
    // public; no browser session), the error-report tunnel, the uptime check, visit counts, and the development-only routine stand-in.
    "/((?!_next/static|_next/image|favicon.ico|api/jobs|api/mcp|api/agent/queue|api/oauth|api/dev/mock-routine|api/dev/mock-github|api/dodo/webhook|api/email/unsubscribe|api/sentry-tunnel|api/health|api/hit|\\.well-known|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
