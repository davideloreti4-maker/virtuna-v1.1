/**
 * The remix page's picture at a time (remix page task 6, addendum §1): the logic of the legacy
 * `src/components/thread/remix-source-viewer.tsx` (`clipWindows` / `windowAt` / `windowAfter`, commit d5ebcd787),
 * re-written on the page model's media, which already hold each clip's start and predicted length. That file stays
 * as it is (legacy look, a client module); these are pure.
 *
 * The app never holds the original's whole file: a run keeps ≤ 8 silent clips (≤ 4 s from an original beat's
 * start) and 30 scrub stills on an even grid. One clock leads; where a clip's window covers the time the clip shows,
 * everywhere else the still at that time.
 */
import type { RemixPageMedia } from "./page-model";

export interface ClipWindow {
  url: string;
  /** Seconds into the original. */
  start: number;
  /** How long the clip runs: its measured length once known, else the prediction. */
  duration: number;
}

/**
 * One window per clip. `measured` (from `loadedmetadata`, keyed by the clip's url) beats the prediction: a clip the
 * budget cut short must shrink its window, not freeze on its last frame. A clip in `failed` has no window, so its
 * time goes back to the stills.
 */
export function clipWindows(
  clips: RemixPageMedia["clips"],
  measured: Readonly<Record<string, number>> = {},
  failed: ReadonlySet<string> = new Set(),
): ClipWindow[] {
  return clips
    .filter((c) => !failed.has(c.url))
    .map((c) => ({ url: c.url, start: c.start, duration: measured[c.url] ?? c.duration }));
}

/** The window covering `t`, half-open: at a window's end the stills (or the next window) take over. */
export function windowAt(windows: readonly ClipWindow[], t: number): ClipWindow | null {
  return windows.find((w) => t >= w.start && t < w.start + w.duration) ?? null;
}

/** The next window strictly ahead of `t`: what a gap preloads. */
export function windowAfter(windows: readonly ClipWindow[], t: number): ClipWindow | null {
  let next: ClipWindow | null = null;
  for (const w of windows) if (w.start > t && (!next || w.start < next.start)) next = w;
  return next;
}

/** The scrub still at `t`: the last one at or before it, the first before any; null without stills. */
export function stillAt(scrub: RemixPageMedia["scrub"], t: number): string | null {
  let at: { t: number; url: string } | null = null;
  for (const s of scrub) if (s.t <= t && (!at || s.t >= at.t)) at = s;
  return (at ?? scrub[0])?.url ?? null;
}
