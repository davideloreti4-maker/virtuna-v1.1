"use client";

import { useEffect, type RefObject } from "react";

/** The height of a footer docked at a phone's foot, so the coach card sits above it. */
export const GUIDE_DOCK_VAR = "--guide-dock";

/**
 * Publishes `ref`'s height as `--guide-dock` on <html> while it is `position: fixed` (a phone), 0 otherwise
 * (a desk, where it sits in the page). Removed on unmount. The card's bottom reads the variable.
 */
export function useGuideDock(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const set = () => {
      const fixed = getComputedStyle(el).position === "fixed";
      root.style.setProperty(GUIDE_DOCK_VAR, fixed ? `${Math.ceil(el.getBoundingClientRect().height)}px` : "0px");
    };
    set();
    const observer = new ResizeObserver(set);
    observer.observe(el);
    window.addEventListener("resize", set);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", set);
      root.style.removeProperty(GUIDE_DOCK_VAR);
    };
  }, [ref]);
}
