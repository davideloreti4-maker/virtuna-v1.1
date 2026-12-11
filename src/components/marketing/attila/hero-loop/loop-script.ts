/**
 * The hero loop's script (owner 2026-12-11, the sketch's timing): the beats a pair goes through, how long each holds,
 * and the small pure rules both the server (hero-loop.tsx) and the browser (loop-stage.tsx) read. No markup, no DOM.
 *
 *   result   both posts side by side (the first paint; held 2.6 s the first time, 4.5 s after a split)
 *   closing  the after slides back behind the before
 *   swap     (from the second round) the before fades and the next pair takes its place
 *   solo     the before alone in the middle, its clip from 0:00
 *   test     the panels pop in beside it and Attila's test plays out on them
 *   tested   the moment card lands
 *   tuck     the panels tuck in toward the phone
 *   (then the split: back to result, the after sliding out on the spring)
 */

export type LoopBeat = "result" | "closing" | "swap" | "solo" | "test" | "tested" | "tuck";

/** How long each beat holds, in ms. `firstHold` is the first paint's result, `hold` every result after a split. */
export const LOOP_MS = {
  firstHold: 2600,
  hold: 4500,
  closing: 550,
  swap: 240,
  solo: 450,
  test: 2000,
  tested: 1000,
  tuck: 300,
} as const;

/** The viewers a test plays to (scale.ts viewersPerTest). */
export const VIEWERS = 1000;

/**
 * The beat after `beat`, and how long `beat` holds. `opening`: the page's first result, not yet replayed. The loop
 * first replays the pair the page opened on (closing → solo, the same pair); every later round moves to the next pair
 * (closing → swap → solo).
 */
export function nextBeat(beat: LoopBeat, opening: boolean): { next: LoopBeat; ms: number } {
  switch (beat) {
    case "result":
      return { next: "closing", ms: opening ? LOOP_MS.firstHold : LOOP_MS.hold };
    case "closing":
      return { next: opening ? "solo" : "swap", ms: LOOP_MS.closing };
    case "swap":
      return { next: "solo", ms: LOOP_MS.swap };
    case "solo":
      return { next: "test", ms: LOOP_MS.solo };
    case "test":
      return { next: "tested", ms: LOOP_MS.test };
    case "tested":
      return { next: "tuck", ms: LOOP_MS.tested };
    case "tuck":
      return { next: "result", ms: LOOP_MS.tuck };
  }
}

/** One pair's whole round, from one result to the next (ms): what the loop costs a visitor per pair. */
export const ROUND_MS = LOOP_MS.hold + LOOP_MS.closing + LOOP_MS.swap + LOOP_MS.solo + LOOP_MS.test + LOOP_MS.tested + LOOP_MS.tuck;

/** The share still watching at `t` seconds, between the test's points (straight between two points). */
export function pctAt(points: readonly (readonly [number, number])[], t: number): number {
  if (points.length === 0) return 0;
  if (t <= points[0]![0]) return points[0]![1];
  for (let i = 1; i < points.length; i++) {
    const [t1, p1] = points[i]!;
    if (t <= t1) {
      const [t0, p0] = points[i - 1]!;
      return t1 === t0 ? p1 : p0 + ((p1 - p0) * (t - t0)) / (t1 - t0);
    }
  }
  return points[points.length - 1]![1];
}

/** The viewers of the 1,000 still watching at the clip's end. */
export const stayedOf = (points: readonly (readonly [number, number])[]) => Math.round((pctAt(points, Infinity) / 100) * VIEWERS);

/** The app's time code: 0:03. */
export const tcode = (t: number) => `0:${String(Math.max(0, Math.round(t))).padStart(2, "0")}`;

/** The line's box (the panel scales it to its width). */
export const LINE_BOX = { w: 120, h: 48 } as const;

/** The test's line, drawn in a box `w` x `h` (the app's MiniCurve rule: y 3 inside the top at 100% and the bottom at 0%). */
export const lineScale = (seconds: number, w: number, h: number) => ({
  x: (t: number) => (Math.max(0, Math.min(seconds, t)) / seconds) * w,
  y: (pct: number) => 3 + (1 - Math.max(0, Math.min(100, pct)) / 100) * (h - 6),
});
