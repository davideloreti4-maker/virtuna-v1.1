"use client";

import { useEffect } from "react";

/** n mod 24, as a CSS length: where a 24 px grid starting at 0 has its next line. */
function gridOffset(v: number): string {
  return `${(((v % 24) + 24) % 24).toFixed(2)}px`;
}

/**
 * Puts the dots of every ink band on the page's own 24 px grid (the prototype's page.js 1159–1171). A band's
 * background starts at its own edge, which can sit anywhere on the page; this shifts it by the band's place,
 * measured from the landing's root (where the paper's grid starts). `[data-ink-half]` is ink from half its height.
 */
export function GridAlign() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-landing="attila"]');
    if (!root) return;
    const align = () => {
      const o = root.getBoundingClientRect();
      root.querySelectorAll<HTMLElement>("[data-ink], [data-ink-half]").forEach((n) => {
        const r = n.getBoundingClientRect();
        const top = r.top - o.top + (n.hasAttribute("data-ink-half") ? n.offsetHeight / 2 : 0);
        n.style.setProperty("--dx", gridOffset(-(r.left - o.left)));
        n.style.setProperty("--dy", gridOffset(-top));
      });
    };
    align();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(align);
    ro?.observe(root);
    void document.fonts?.ready.then(align);
    return () => ro?.disconnect();
  }, []);
  return null;
}
