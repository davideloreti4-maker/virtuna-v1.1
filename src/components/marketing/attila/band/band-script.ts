/**
 * The band's side-by-side as data: everyone else posts and waits two days for the numbers; Attila shows the video to
 * the 1,000 first, fixes the opening and is done long before the clock on the left reaches 48 h. Ported from the
 * approved prototype (landing-2026-11-24/d10/top/page.js 956–1146, `BT` / `BEND`).
 * Times are seconds on the band's own clock, which starts once, when the comparison's top passes `BAND.startAt` of the
 * screen's height. Durations are the app's: a part comes in over 0.42 s, the line draws over 1.5 s (film-script LAND),
 * the ring fills over 0.9 s. No DOM here: band.tsx draws the final frame, band-engine.ts moves it.
 */
import { CLIP, CURVE, NAMED, SCENES } from "../hero/film-script";
import { RING44, rpoly } from "../hero/film-markup";
import { SAMPLE } from "../sample";

/**
 * Attila is done at 3.9 s; the left clock runs 0 h → 48 h from 0.6 to 8.6 s, at one rate; "It flopped." at 8.6; the
 * band ends at 9.2. `startAt` is not a time: the share of the screen's height the comparison's top passes to start it.
 */
export const BAND = { attilaDone: 3.9, clockFrom: 0.6, clockTo: 8.6, flopAt: 8.6, end: 9.2, startAt: 0.65 } as const;

/**
 * Each step's moment. Everyone else: the Post pill pressed at 0.25 s, "Posted" from 0.42. Attila: the line draws from 0
 * to 1.5 s (the drop and "A third leave by 0:03." 0.5–1.4: LAND), the second step's dot at 1.8, the best opening rises
 * in at 1.95, its ring fills 2.55–3.45, "Post the one that hits." at 3.6.
 */
export const STEP = { press: 0.25, posted: 0.42, line: 1.5, test2: 1.8, opening: 1.95, ring: 2.55, hit: 3.6 } as const;
/** A part comes in over this long (the app's .42 s). */
export const IN = 0.42;
/** The score ring fills over this long. */
export const RING_FOR = 0.9;
/** A step not reached yet stands at this opacity. */
export const DIM = 0.32;
/** The left clock: two days, in hours; its hand goes round four times on the way. */
export const HOURS = 48;
export const TURNS = 4;

/** The observer margin that reports the comparison's top past `startAt` of the screen (0px 0px -35% 0px). */
export const START_MARGIN = `0px 0px -${Math.round((1 - BAND.startAt) * 100)}% 0px`;

/** The best opening (sample hooks[0]) and its score: of every 100 viewers, how many would stop to watch. */
export const BEST = SAMPLE.hooks[0]!;
/** The 44 px ring's 300° track, and its arc filled to `p` of the score. */
export const RING_TRACK = `${RING44.A.toFixed(2)} ${RING44.C.toFixed(2)}`;
export const ringDash = (p: number) => `${(((RING44.A * BEST.score) / 100) * p).toFixed(2)} ${RING44.C.toFixed(2)}`;

/**
 * Attila's line, drawn in a 408 x 50 box (its width on a 1440 screen). The SVG stretches to its box
 * (preserveAspectRatio none, strokes that keep their width), so it fits any card without measuring; the end dot is a
 * round element of its own beside it. Geometry from page.js buildCurve: the curve's rounded polyline, the named scene's
 * coral (0:02–0:03) with its soft band, the fill under it.
 */
export const LINE_BOX = { w: 408, h: 50 } as const;
export function bandLine() {
  const { w: W, h: H } = LINE_BOX;
  const x = (t: number) => (t / CLIP) * W;
  const y = (v: number) => 3 + (1 - v) * (H - 7);
  const line = rpoly(CURVE.map((v, t) => [x(t), y(v)] as const));
  const [n0, n1] = SCENES[NAMED]!;
  const a = x(n0);
  const b = x(n1);
  const bw = Math.max(8, b - a);
  return {
    line,
    fill: `${line}L${W} ${H}L0 ${H}Z`,
    /** the coral stretch of the line */
    drop: { x: a, w: b - a },
    /** the soft band behind it */
    soft: { x: a - (bw - (b - a)) / 2, w: bw },
    /** the end dot's centre, from the top */
    endY: y(CURVE[CLIP] ?? 0),
  };
}
