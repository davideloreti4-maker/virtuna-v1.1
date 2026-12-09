"use client";

import { useEffect } from "react";

import { usePaused } from "./pause";
import { usePrefersReducedMotion } from "./use-in-view";

/**
 * Clips that play while on screen, inside `root` (formats.tsx's strip, remixers.tsx's pairs, results.tsx's panes, founder.tsx's posts): nothing is fetched until the page has loaded (the headline stays the largest
 * paint, and the clips never compete with it on a slow phone). Then each clip gets its source when it comes near the
 * screen, plays muted while it is on screen and pauses when it leaves. Under the page's pause or reduced motion none
 * plays: the stills stay. A phone that refuses to autoplay (low-power mode) keeps the still too.
 *
 * `eager` (the hero's pair, flop-to-viral.tsx: in the first screen on a phone) starts as soon as the page runs instead
 * of at its `load`: on a throttled phone `load` came 1.1–3.5 s after the first paint, and the clips waited for it.
 */
export function StripClips({ root: selector = "[data-formats]", eager = false }: { root?: string; eager?: boolean } = {}) {
  const paused = usePaused();
  const reduce = usePrefersReducedMotion();

  useEffect(() => {
    const root = document.querySelector(selector);
    if (!root) return;
    const clips = [...root.querySelectorAll<HTMLVideoElement>("video[data-src]")];
    if (paused || reduce || typeof IntersectionObserver === "undefined") {
      for (const v of clips) v.pause();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = e.target;
          if (!(v instanceof HTMLVideoElement)) continue;
          if (e.isIntersecting) {
            if (!v.getAttribute("src")) {
              // the clip shows over its still only once it has a frame to show
              v.addEventListener("playing", () => v.setAttribute("data-on", ""), { once: true });
              v.src = v.dataset.src!;
            }
            v.play().catch(() => {});
          } else {
            v.pause();
          }
        }
      },
      { rootMargin: "0px 160px" },
    );
    const watch = () => {
      for (const v of clips) io.observe(v);
    };
    if (eager || document.readyState === "complete") watch();
    else window.addEventListener("load", watch, { once: true });
    return () => {
      window.removeEventListener("load", watch);
      io.disconnect();
    };
  }, [paused, reduce, selector, eager]);

  return null;
}
