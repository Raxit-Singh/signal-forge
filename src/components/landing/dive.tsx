"use client";

import { useEffect, useRef } from "react";
import type { Stage } from "./dive-scene";

// The camera's flight into Heardex, drawn in WebGL (dive-scene.ts). This file stays light: three.js is fetched only
// when the visitor scrolls near the flight, so it is not part of the page's first load.
export const VANISH = [0.76, 0.87] as const; // where along the flight it fades out (the mentions come up as it goes)

/** three.js needs a working WebGL2 context; some browsers, GPUs and remote sessions have none or a partial one. */
function hasWebGL2(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ok = !!gl && typeof gl.texImage3D === "function" && !gl.isContextLost();
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

const stages = new WeakMap<HTMLElement, Stage>();

/** Places the camera, `d` 0..1 along the flight. `size` is the mark's width on screen at the start (the network's hub). */
export function poseDive(root: HTMLElement, d: number, size: number) {
  stages.get(root)?.pose(d, size);
}

/** Flies the camera back out, `o` 0..1 (0 hands it back to `poseDive`). At 1 it is overhead, the mark as wide as at the start. */
export function poseDiveOut(root: HTMLElement, o: number) {
  stages.get(root)?.out(o);
}

/** The canvas the flight is drawn on; hidden until it starts. */
export function Dive() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = root.current!;
    // Without WebGL the flight is skipped: the canvas stays hidden and the page carries on.
    if (!hasWebGL2()) return;
    let stage: Stage | undefined;
    let gone = false;
    const start = async () => {
      let build: typeof import("./dive-scene").build;
      try {
        ({ build } = await import("./dive-scene"));
      } catch {
        return; // offline, or the file failed to load: no flight, the page carries on
      }
      if (gone) return;
      try {
        stage = build(el, canvas.current!);
      } catch {
        return;
      }
      const s = stage;
      // A context that fails while drawing (lost, or missing a feature) switches the flight off for good.
      const guard = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => {
        try {
          f(...a);
        } catch {
          stages.delete(el);
          el.style.display = "none";
        }
      };
      stages.set(el, { pose: guard(s.pose), out: guard(s.out), dispose: s.dispose });
    };
    // three.js is fetched once the story section is half a screen away (the flight itself is many scrolls further on),
    // so it is never part of the first load.
    const near = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      near.disconnect();
      void start();
    }, { rootMargin: "50% 0px" });
    near.observe(el);
    return () => {
      gone = true;
      near.disconnect();
      stages.delete(el);
      try {
        stage?.dispose();
      } catch {
        // already gone
      }
    };
  }, []);

  return (
    <div ref={root} data-dive className="dv" aria-hidden>
      <canvas ref={canvas} className="block h-full w-full" />
    </div>
  );
}
