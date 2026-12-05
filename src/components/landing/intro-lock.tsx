"use client";

import { useEffect } from "react";

// The opening plays out before the page can be scrolled: until the answer is sharp and the bar and eclipse are in.
// --answer (1.7s) + the slowest word of the answer (1.2s, plus its 0.3s stagger) — keep in step with landing.css.
const INTRO_MS = 3300;
/** Fired when the opening starts and when it has played (<html data-intro="playing"> meanwhile); the cookie banner waits for it. */
export const INTRO_EVENT = "hx:intro";
/** Set once the opening has played in this browser; later visits skip the question and start at the answer. */
export const INTRO_SEEN_KEY = "hx-intro-seen";
/** <html data-intro-seen> before first paint, so a returning visitor never sees the opening start. Inline, so it is plain text. */
export const INTRO_SEEN_SCRIPT = `try{if(localStorage.getItem("${INTRO_SEEN_KEY}"))document.documentElement.setAttribute("data-intro-seen","")}catch(e){}`;

/**
 * Holds the page at the top while the opening plays. Skipped for reduced motion, which shows the finished page, for
 * a link to a section (/#pricing, /#faq): that visitor goes straight there, and the bar shouldn't wait for an opening
 * they aren't watching, and for a visitor who has already seen it (INTRO_SEEN_SCRIPT).
 */
export function IntroLock() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.documentElement.hasAttribute("data-intro-seen")) return;
    if (location.hash.length > 1) {
      document.querySelector<HTMLElement>(".hx")?.style.setProperty("--answer", "0ms");
      return;
    }
    // A reload mid-page starts again at the top, so the opening is always seen from the start.
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    const root = document.documentElement;
    root.style.scrollbarGutter = "stable"; // where scrollbars take space, the page does not jump when it unlocks
    root.style.overflow = "hidden";
    document.body.style.overflow = "hidden"; // iOS Safari needs both
    root.dataset.intro = "playing";
    dispatchEvent(new Event(INTRO_EVENT));
    const release = () => {
      root.style.overflow = "";
      document.body.style.overflow = "";
      if (root.dataset.intro !== "playing") return;
      delete root.dataset.intro;
      dispatchEvent(new Event(INTRO_EVENT));
    };
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(INTRO_SEEN_KEY, "1"); } catch { /* private mode: it plays again next time */ }
      release();
    }, INTRO_MS);
    return () => {
      clearTimeout(timer);
      release();
    };
  }, []);
  return null;
}
