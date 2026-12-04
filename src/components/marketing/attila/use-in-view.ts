"use client";

import { type RefObject, useEffect, useState, useSyncExternalStore } from "react";

/**
 * True while the element is on screen (or within `rootMargin` of it). The landing's loops play only while this is
 * true. False on the server and until the observer first reports.
 */
export function useInView(ref: RefObject<Element | null>, rootMargin = "0px"): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setInView(last.isIntersecting);
      },
      { rootMargin },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

const REDUCE = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (notify: () => void) => {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", notify);
  return () => mq.removeEventListener("change", notify);
};

/**
 * The visitor's reduced-motion setting, live. False on the server and during hydration (the first frame is the same
 * either way), then the real value. Unlike `src/hooks/usePrefersReducedMotion` (true until mounted), a visitor who
 * has not asked for less motion never sees a loop's final frame flash before it starts.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
}
