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

/** The room a desk's page keeps at its foot for the coach card (read by the shell's <main> from md up). */
export const GUIDE_RESERVE_VAR = "--guide-reserve";
/** The card's distance from the window's foot on a desk (`md:bottom-6`), and a gap above it. */
const RESERVE_EXTRA = 24 + 16;

/**
 * While `on`, publishes `ref`'s height plus `RESERVE_EXTRA` as `--guide-reserve` on <html>, so the page
 * scrolls its last row clear of the card on a desk (the shell pads <main> with it from md up; a phone does
 * not read it). Removed when off and on unmount.
 */
export function useGuideReserve(ref: RefObject<HTMLElement | null>, on: boolean): void {
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty(GUIDE_RESERVE_VAR, `${Math.ceil(el.getBoundingClientRect().height) + RESERVE_EXTRA}px`);
    set();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(set);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(GUIDE_RESERVE_VAR);
    };
  }, [ref, on]);
}
