"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

// Public pages are built once and served from the cache, so the server can't know who is visiting. The browser can:
// a Supabase session cookie means someone is signed in. Pages render for a signed-out visitor first and switch the
// calls to action after hydration. A stale cookie only means "Open dashboard" leads to the sign-in page.

type Start = { href: string; label: string };
const DASHBOARD: Start = { href: "/overview", label: "Open dashboard" };
const SESSION = /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/;
const noopSubscribe = () => () => {};

export function useSignedIn(): boolean {
  return useSyncExternalStore(noopSubscribe, () => SESSION.test(document.cookie), () => false);
}

/** The visitor's next step: the dashboard when signed in, otherwise the given signed-out start. */
export function useStart(start: Start): Start {
  const signedIn = useSignedIn();
  return start.href === DASHBOARD.href || signedIn ? DASHBOARD : start;
}

export function StartLink({ start, className, suffix = "" }: { start: Start; className?: string; suffix?: string }) {
  const s = useStart(start);
  return <Link href={s.href} className={className}>{s.label}{suffix}</Link>;
}

/** Only for signed-out visitors (sign-in links, "no credit card" notes). */
export function SignedOutOnly({ start, children }: { start?: Start; children: React.ReactNode }) {
  const signedIn = useSignedIn();
  return signedIn || start?.href === DASHBOARD.href ? null : <>{children}</>;
}

/** The top bar's account button: Sign in, or Open dashboard. */
export function AccountLink({ start, className }: { start: Start; className?: string }) {
  const s = useStart(start);
  const inside = s.href === DASHBOARD.href;
  return <Link href={inside ? s.href : "/login"} className={className}>{inside ? s.label : "Sign in"}</Link>;
}
