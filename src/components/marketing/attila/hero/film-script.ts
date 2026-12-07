/**
 * The hero film's timeline as data: the beats, their times, the counts and the app's timing curves. No DOM here
 * (film-engine.ts draws it).
 *
 * Film v2 (2026-12-06): one screen and no scene changes. The window shows the app's result page (/simulation/[id]) for
 * the example account, finished and at rest from the first frame, and the loop is what that page does when its video
 * is played:
 *   wide  (from 960 px), 10 s:  rest 1.4 → the video plays 4.5 → the Brain tab 3.0 (the video runs on) → the end 1.1
 *   phone (under 960 px), 7 s:  rest 1.4 → the video plays 4.5 → the end 1.1
 * "The end" is the page at rest again, as the app shows it when a video stops: 460 of 1,000 watched to the end, the
 * Audience tab. It runs straight into the next loop's rest, so the result stands still for 2.5 s between two plays.
 * Every state is a function of the film's clock (`frameAt`), so a paused film, a resize or a still shows exactly that
 * moment.
 */
import { SAMPLE } from "../sample";

/** The clip's length in seconds; the curve has one point a second, 0..CLIP. */
export const CLIP = SAMPLE.clipSeconds;
export const CURVE = SAMPLE.curve;
/** Viewers who watch to the end, of 1,000 (460). */
export const NCOUNT = Math.round((CURVE[CLIP] ?? 0) * 1000);

/** The clip's seven scenes [from, to) in seconds, and the named one (0:02–0:03, where a third leave). */
export const SCENES: readonly (readonly [number, number])[] = [[0, 2], [2, 3], [3, 7], [7, 12], [12, 17], [17, 23], [23, 29]];
export const NAMED = 1;
export const NAMED_END = SCENES[NAMED]![1];

/* ── the loop ── */

/** The film's two layouts: the app's wide window (from 960 px) and its phone screen. */
export type Layout = "desk" | "phone";
export type BeatId = "rest" | "play" | "brain" | "end";
export type Beat = { readonly id: BeatId; readonly start: number; readonly end: number };

/** How long each beat lasts, in seconds. */
export const BEAT = { rest: 1.4, play: 4.5, brain: 3, end: 1.1 } as const;

const line = (ids: readonly BeatId[]) => {
  let t = 0;
  const beats: Beat[] = ids.map((id) => ({ id, start: t, end: (t = Math.round((t + BEAT[id]) * 1000) / 1000) }));
  return { total: t, beats } as const;
};
/** The film's beats on its clock, in seconds, for each layout. The phone has no Brain beat: its stage ends above the tabs. */
export const FILM: Record<Layout, { readonly total: number; readonly beats: readonly Beat[] }> = {
  desk: line(["rest", "play", "brain", "end"]),
  phone: line(["rest", "play", "end"]),
};

/** One moment of the film: its beat, where the video's playhead is (seconds; -1 = at rest), and whether Brain is open. */
export type Frame = { readonly beat: BeatId; readonly vt: number; readonly brain: boolean };

/** The film at `f` seconds on its clock (any number: the loop comes round). */
export function frameAt(layout: Layout, f: number): Frame {
  const { total, beats } = FILM[layout];
  /* a clock inside the loop is taken as it is (no rounding at a beat's edge); any other comes round */
  const t = f >= 0 && f < total ? f : ((f % total) + total) % total;
  const beat = beats.find((b) => t < b.end) ?? beats[0]!;
  if (beat.id === "rest" || beat.id === "end") return { beat: beat.id, vt: -1, brain: false };
  /* the video plays from 0:00 when the play beat starts, and runs on under the Brain tab */
  const p0 = beats.find((b) => b.id === "play")?.start ?? 0;
  return { beat: beat.id, vt: t - p0, brain: beat.id === "brain" };
}

/* ── the app's timing curves: cubic-bezier(x1, y1, x2, y2) as a function of 0..1 ── */
const bez = (x1: number, y1: number, x2: number, y2: number) => {
  const cx = (t: number, a: number, b: number) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 30; i++) {
      t = (lo + hi) / 2;
      if (cx(t, x1, x2) < x) lo = t;
      else hi = t;
    }
    return cx(t, y1, y2);
  };
};
export const DRAW = bez(0.3, 0.1, 0.2, 1);
export const EASE_OUT = bez(0, 0, 0.58, 1);
export const INOUT = bez(0.65, 0, 0.35, 1);
export const SETTLE = bez(0.2, 0.8, 0.2, 1);
export const c01 = (x: number) => Math.max(0, Math.min(1, x));

/** The step between two scores filling in turn, in seconds (the app's hooks card; price/scroll-player.ts reads it). */
export const CC = { scoreK: 0.38 } as const;

/** The share still watching t seconds into the clip (the curve, read between its whole seconds). */
export const at = (t: number) => {
  const k = Math.max(0, Math.min(CLIP, t));
  const i = Math.min(CLIP - 1, Math.floor(k));
  const a = CURVE[i] ?? 0;
  const b = CURVE[i + 1] ?? a;
  return a + (b - a) * (k - i);
};
/**
 * The app's landing (result/landing.tsx): each part's opacity `ms` into it; the line draws over 1.5 s. The film no
 * longer plays it (the result is there from the first frame); the band's engine does (band/band-engine.ts).
 */
const fade = (msIn: number, delay: number, dur: number) => EASE_OUT(c01((msIn - delay) / dur));
export const LAND = {
  draw: (msIn: number) => DRAW(c01(msIn / 1500)),
  coral: (msIn: number) => fade(msIn, 500, 400),
  fill: (msIn: number) => fade(msIn, 900, 800),
  dot: (msIn: number) => fade(msIn, 1200, 300),
  strip: (msIn: number) => fade(msIn, 0, 500),
  rest: (msIn: number) => fade(msIn, 900, 500),
} as const;

/** 0:07 — seconds as the app writes them (lib/result/format.ts `timecode`: rounded to the whole second). */
export const tcode = (t: number) => `0:${String(Math.max(0, Math.round(t))).padStart(2, "0")}`;
/** 1,000 */
export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** The scene under a moment of the video: its end (curve.tsx: the dot and the chip sit there). */
export const sceneEnd = (vt: number) => SCENES[Math.max(0, SCENES.findIndex(([, b]) => vt < b))]![1];

/**
 * The count under the video (viewer-count.tsx): at rest (vt < 0) the viewers who watched to the end (460); while the
 * video plays, the line's value at the playhead. Nothing eases between the two: when the video stops the app shows the
 * end's count at once.
 */
export function countAt(vt: number): number {
  return vt < 0 ? NCOUNT : Math.round(at(vt) * 1000);
}
/** The words beside the count (lib/result/count.ts): "of 1,000" and what the number counts. */
export const countWords = (vt: number) => `of 1,000 ${vt < 0 ? "watched to the end" : "still watching"}`;

/** How the share who left by a moment reads in the app's sentence: "A third" for 0.33. */
export function shareWord(share: number): string {
  const words: Record<number, string> = { 2: "Half", 3: "A third", 4: "A quarter", 5: "A fifth" };
  const k = Math.round(1 / share);
  return Math.abs(1 / k - share) < 0.02 && words[k] ? words[k] : `${Math.round(share * 100)}%`;
}
