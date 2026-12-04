import { useSyncExternalStore } from "react";

/*
 * The landing's one pause (WCAG 2.2.2): a visitor who pauses one section pauses every moving part of the page. The hero
 * film, the band and the platform panels play only while it is false; `PausedAttr` (pause-control.tsx) marks the
 * landing root so the CSS loops hold too. In memory only: a new visit starts playing.
 */
let paused = false;
const subs = new Set<() => void>();

export function isPaused(): boolean {
  return paused;
}

export function setPaused(v: boolean): void {
  if (v === paused) return;
  paused = v;
  for (const cb of subs) cb();
}

export function subscribePaused(cb: () => void): () => void {
  subs.add(cb);
  return () => subs.delete(cb);
}

/** The pause, live. False on the server and during hydration. */
export function usePaused(): boolean {
  return useSyncExternalStore(subscribePaused, isPaused, () => false);
}
