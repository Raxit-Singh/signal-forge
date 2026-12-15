"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { countedPath, sourceOf, type TrafficEvent } from "@/lib/traffic";

// Counts visits without cookies or storage: the source lives in this variable until the page is closed or reloaded.
let source: string | null = null;
let last = "";

const signedIn = () => /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/.test(document.cookie);

function send(event: TrafficEvent, path: string) {
  const body = JSON.stringify({ event, path, source: source ?? "unknown" });
  if (!navigator.sendBeacon?.("/api/hit", body)) void fetch("/api/hit", { method: "POST", body, keepalive: true }).catch(() => {});
}

/** The visit's source, for a link that leaves the page with a full load (/start). */
export const visitSource = () => source;

export function Traffic() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === last || signedIn()) return;
    const first = last === "";
    last = pathname;
    const path = countedPath(pathname);
    if (first) {
      const from = sourceOf({ search: location.search, referrer: document.referrer, host: location.host });
      source = from;
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const inside = document.referrer.startsWith(`${location.origin}/`);
      if (path && from && !inside && nav?.type !== "reload" && nav?.type !== "back_forward") send("visit", path);
    }
    if (path) send("view", path);
    // Reached only after an account was requested with an email and password.
    if (pathname === "/signup/check-email") send("signup", "/signup");
  }, [pathname]);

  // "Continue with Google / GitHub" on the sign-up page leaves the site, so it counts when pressed.
  useEffect(() => {
    if (pathname !== "/signup") return;
    const onSubmit = (e: SubmitEvent) => {
      if (e.target instanceof HTMLFormElement && e.target.elements.namedItem("provider")) send("signup", "/signup");
    };
    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, [pathname]);

  return null;
}
