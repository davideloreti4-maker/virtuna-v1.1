/**
 * The hero film's timeline as data: the beats, their times, the counts and the app's timing curves. No DOM here
 * (film-engine.ts draws it). Ported from the prototype (landing-2026-11-24/v3/page.js, the fx block, 2026-11-30):
 * one loop of the real app, about 26.6 s:
 *   Home ("Simulate" + "my last video", sent) → the wait → the result lands (1,000 → 460) → the video plays (the
 *   playhead runs along the line, the count under the video ticks down) → Brain (lit as 0:07 arrives) → the video
 *   stops, Audience (46% stayed, who left and when) → the chat: "Fix the first 3 seconds", three openings, scored.
 * T is that loop from Home. The film plays it turned round to open on the result (d10/top page.js 144–149, "the d8
 * clock"): its own clock starts at the landing, after a short hold on the landing's first frame (LEAD, first load only),
 * and liveAt maps it onto T. Every state is a function of the film's clock, so a paused film, a resize or a still shows
 * exactly that moment.
 */
import { SAMPLE } from "../sample";

/** The clip's length in seconds; the curve has one point a second, 0..CLIP. */
export const CLIP = SAMPLE.clipSeconds;
export const CURVE = SAMPLE.curve;
/** What the film types: on Home, then in the chat. */
export const TYPED = SAMPLE.film.typed;
export const ASK = SAMPLE.film.ask;
/** Viewers who watch to the end, of 1,000 (460). */
export const NCOUNT = Math.round((CURVE[CLIP] ?? 0) * 1000);

/* The film's clock, in seconds. A: Home, to TA. B: the result, in after GAP: the wait, the landing at L0, play at P0,
   Brain at BR, stop and Audience at ST. C: the chat, from C0. TOTAL: the loop. A scene that leaves fades out over GONE. */
const TA = 2.9;
const GAP = 0.14;
const GONE = 0.4;
const WAIT = 2.0;
const L0 = TA + GAP + WAIT;
const P0 = L0 + 2.8;
const BR = P0 + 3.6;
const ST = BR + 4.8;
const C0 = ST + 3.2;
const TOTAL = C0 + 7.2;
export const T = { TA, GAP, GONE, WAIT, L0, P0, BR, ST, C0, TOTAL } as const;

/** A hold on the landing's first frame before the very first landing, in seconds (first load only, not in the loop). */
export const LEAD = 0.25;
/** The time on T for a time `f` on the film's clock: 0 is the landing, the loop comes round to it; f < 0 is the hold. */
export const liveAt = (f: number) => (f < 0 ? L0 : (L0 + f) % TOTAL);

/** Home's cues, in seconds from the start: Simulate lit, picked, the words typed one key at a time, send ready, pressed, sent. */
export const CUE = { lit: 0.98, pick: 1.26, type: 1.62, key: 0.046, ready: 2.28, press: 2.46, sent: 2.62 } as const;

/** The chat's cues, in seconds from C0: the ask is typed and sent; "Writing hooks"; the card; the three scores fill in turn. */
export const CC = (() => {
  const type = 0.75;
  const key = 0.046;
  const ready = type + ASK.length * key + 0.06;
  const press = ready + 0.16;
  const sent = press + 0.15;
  const think = sent + 0.4;
  const card = think + 0.85;
  const score = card + 0.5;
  return { type, key, ready, press, sent, think, card, score, scoreK: 0.38 } as const;
})();

/* The wait's strip: tile k takes its frame at FILL0 + k·FILLK s into the wait. GLIDE: the thread moving up for a new
   message. The phone's view pans down to the switch from PAN0 (just after the drop at 0:03) over PAN_S; there Brain is
   chosen once it has arrived (on a wide window, where the switch is in view, at BR). */
export const FILL0 = 0.3;
export const FILLK = 0.2;
export const GLIDE = 0.36;
export const PAN0 = BR - 0.7;
export const PAN_S = 1.3;

/** The clip's seven scenes [from, to) in seconds, and the named one (0:02–0:03, where a third leave). */
export const SCENES: readonly (readonly [number, number])[] = [[0, 2], [2, 3], [3, 7], [7, 12], [12, 17], [17, 23], [23, 29]];
export const NAMED = 1;
export const NAMED_END = SCENES[NAMED]![1];

const ms = (s: number) => Math.round(s * 1000);

export type SceneId = "home" | "wait" | "land" | "play" | "brain" | "audience" | "chat";

/** The film's scenes on its clock, in ms. Brain starts at BR on a wide window (0.8 s later on a phone, once the view
    has panned down to the switch). */
export const FILM: { totalMs: number; scenes: readonly { id: SceneId; startMs: number; endMs: number }[] } = {
  totalMs: ms(TOTAL),
  scenes: (
    [
      ["home", 0, TA],
      ["wait", TA, L0],
      ["land", L0, P0],
      ["play", P0, BR],
      ["brain", BR, ST],
      ["audience", ST, C0],
      ["chat", C0, TOTAL],
    ] as const
  ).map(([id, a, b]) => ({ id, startMs: ms(a), endMs: ms(b) })),
};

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

/** The share still watching t seconds into the clip (the curve, read between its whole seconds). */
export const at = (t: number) => {
  const k = Math.max(0, Math.min(CLIP, t));
  const i = Math.min(CLIP - 1, Math.floor(k));
  const a = CURVE[i] ?? 0;
  const b = CURVE[i + 1] ?? a;
  return a + (b - a) * (k - i);
};
/** The landing (landing.tsx): each part's opacity `ms` into it; the line draws over 1.5 s. */
const fade = (msIn: number, delay: number, dur: number) => EASE_OUT(c01((msIn - delay) / dur));
export const LAND = {
  draw: (msIn: number) => DRAW(c01(msIn / 1500)),
  coral: (msIn: number) => fade(msIn, 500, 400),
  fill: (msIn: number) => fade(msIn, 900, 800),
  dot: (msIn: number) => fade(msIn, 1200, 300),
  strip: (msIn: number) => fade(msIn, 0, 500),
  rest: (msIn: number) => fade(msIn, 900, 500),
} as const;

/** 0:07 */
export const tcode = (t: number) => `0:${String(Math.floor(t)).padStart(2, "0")}`;
/** 1,000 */
export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** The scene under a moment of the video: its end (curve.tsx: the dot and the chip sit there). */
export const sceneEnd = (vt: number) => SCENES[Math.max(0, SCENES.findIndex(([, b]) => vt < b))]![1];

/** The count's roll as the result lands (count.ts: ROLL_MS 1500, ease-out cubic, whole numbers), ms into the landing. */
export const rolled = (msIn: number) =>
  msIn >= 1500 ? NCOUNT : Math.round(1000 + (NCOUNT - 1000) * (1 - Math.pow(1 - Math.max(0, msIn) / 1500, 3)));

/** Still watching when the video stops at ST (530). */
export const STOPN = Math.round(at(ST - P0) * 1000);

/**
 * Viewers still watching at `ms` on the film's clock: all 1,000 until the video plays; while it plays, the line's value
 * at the playhead; at the stop it settles on the end (460) over 0.7 s and holds there through the chat.
 */
export function countAt(msOnClock: number): number {
  const t = Math.max(0, Math.min(TOTAL, msOnClock / 1000));
  if (t < P0) return 1000;
  if (t < ST) return Math.round(at(t - P0) * 1000);
  return Math.round(STOPN + (NCOUNT - STOPN) * EASE_OUT(c01((t - ST) / 0.7)));
}

/** The count as the result reveals it: 1,000 until the landing, then the roll down to 460, held to the loop's end. */
export function landedAt(msOnClock: number): number {
  const t = Math.max(0, Math.min(TOTAL, msOnClock / 1000));
  return t < L0 ? 1000 : rolled((t - L0) * 1000);
}

/** The number under the clip (the app's count): the roll while the result lands, then the viewers still watching. */
export function shownAt(msOnClock: number): number {
  const t = msOnClock / 1000;
  return t >= L0 && t < P0 ? landedAt(msOnClock) : countAt(msOnClock);
}

/** How the share who left by a moment reads in the app's sentence: "A third" for 0.33. */
export function shareWord(share: number): string {
  const words: Record<number, string> = { 2: "Half", 3: "A third", 4: "A quarter", 5: "A fifth" };
  const k = Math.round(1 / share);
  return Math.abs(1 / k - share) < 0.02 && words[k] ? words[k] : `${Math.round(share * 100)}%`;
}
