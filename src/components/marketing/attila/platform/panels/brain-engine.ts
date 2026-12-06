/**
 * Panel 3, what holds attention (a port of the prototype's s5.js panel 3): Nia's video beside a model of her viewers'
 * attention. Four signals, each the modelled activity of one system against its own resting level (0 = rest), drawn
 * as four small curves; a marker walks along them with the video; a line over them reads the moment in one sentence.
 * The still brain picture warms with the signals (`--heat`); the app's 3D brain, once it draws, is handed the second
 * (`onT`) and paints the same four signals (brain-bold.ts).
 *
 * One clock, on requestAnimationFrame: a pass plays the video's 29 seconds in 12 (the 9-second clip at 0.75, the first
 * three seconds stretched as in panel 2), holds the end for 1.8 s, then starts again. Made, it holds 0:07, focus at
 * its highest (also its final frame). The DOM is written only when something changes.
 */
import { EXAMPLE_CLIP, type Keys, SAMPLE } from "../../sample";
import { changes, CLIP, clipPlayer, END, FIRST_GONE, keep, rafClock, tc } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";
import { warp } from "./scroll-engine";

/** A pass: the video in PLAY ms, then its end held for HOLD. */
export const PLAY = 12000;
export const HOLD = 1800;
export const PASS = PLAY + HOLD;
/** The clip's 9 seconds over the 12 s of a pass. */
const RATE = 0.75;
/** The reading fades out this long before it changes (ms). */
const SWAP = 250;
/** The 3D brain is handed a new second at most this often (ms): it walks its surface between them itself. */
const FEED = 250;
/** How fast the still picture's warmth follows the signals (per second; the app's BOLD lerp). */
const LERP = 5.5;

/** A signal's level at second t: eased between its keys (s5.js `at`). */
export function level(keys: Keys, t: number) {
  const first = keys[0]!;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < keys.length; i++) {
    const [b, vb] = keys[i]!;
    if (t <= b) {
      const [a, va] = keys[i - 1]!;
      const s = (1 - Math.cos((Math.PI * (t - a)) / (b - a))) / 2;
      return va + (vb - va) * s;
    }
  }
  return keys.at(-1)![1];
}

/** The four signals, in the order the panel lists them (the app's result page names them the same). */
export const SIGNALS = [
  { name: "Eyes", what: "what there is to look at", keys: SAMPLE.attention.eyes },
  { name: "Focus", what: "how closely they follow", keys: SAMPLE.attention.focus },
  { name: "Feeling", what: "how much it moves them", keys: SAMPLE.attention.feeling },
  { name: "Wandering", what: "how far the mind drifts", keys: SAMPLE.attention.wandering },
].map((s) => ({ ...s, at: (t: number) => level(s.keys, t) }));

/** The moment the panel holds: focus at its highest (0:07). */
export const BRAIN_AT = SAMPLE.attention.focus.reduce((m, k) => (k[1] > m[1] ? k : m))[0];

/** The reading of the moment: [from second, what the four lines say then]. */
export const READ: readonly (readonly [number, string])[] = [
  [0, "She says hello. Their minds start to drift."],
  [2.4, `A third leave by ${tc(FIRST_GONE)}, while their minds drift.`],
  [4.4, "The $40 week is named. Eyes and focus climb."],
  [6.4, "Focus is at its highest."],
  [11, "The ones who stayed are with her. Feeling holds above rest."],
  [18.5, "Focus slips below rest."],
  [22, "Focus is at its lowest. Minds drift again."],
  [26.5, `${END} watch to the end.`],
];
export const readAt = (T: number) => READ.reduce((i, [from], j) => (T >= from ? j : i), 0);

/** Where a level stands against rest, in words. */
export const restWord = (v: number) => (v > 0.06 ? "above rest" : v < -0.06 ? "below rest" : "at rest");
/** A signal's curve in its 132 x 40 row: the clip across, rest at 20. */
export const X = (t: number) => 4 + (t / CLIP) * 124;
export const Y = (v: number) => 20 - v * 15;
export const curveOf = (keys: Keys) => {
  let d = "";
  for (let t = 0; t <= CLIP + 0.001; t += 0.25) d += `${d ? "L" : "M"}${X(t).toFixed(2)} ${Y(level(keys, t)).toFixed(2)}`;
  return d;
};
/** How warm the still brain is: what runs above rest, feeling counting a little less. */
export const heatOf = (S: readonly number[]) => {
  const up = (i: number) => Math.max(0, S[i] ?? 0);
  return Math.max(0.08, Math.min(1, (up(0) + up(1) + up(2) * 0.6 + up(3)) / 1.6));
};
export const levelsAt = (T: number) => SIGNALS.map((s) => s.at(T));

export function createBrain(root: HTMLElement, onT?: (t: number) => void): PanelEngine {
  const time = root.querySelector<HTMLElement>('[data-f="t"]');
  const read = root.querySelector<HTMLElement>('[data-f="read"]');
  const bar = root.querySelector<HTMLElement>('[data-f="bar"]');
  const fb = root.querySelector<HTMLElement>(".br-fb");
  const R = [...root.querySelectorAll<HTMLElement>(".br-row")].map((row) => ({
    clip: row.querySelector("clipPath rect"),
    mk: row.querySelector(".mk"),
    dot: row.querySelector(".dot"),
    word: row.querySelector("em"),
  }));
  if (!time || !read || !bar || !fb || R.length !== SIGNALS.length || R.some((r) => !r.clip || !r.mk || !r.dot || !r.word)) return NOOP_ENGINE;
  const restore = keep(
    [bar, fb, read, ...R.flatMap((r) => [r.clip!, r.mk!, r.dot!])],
    ["style", "class", "width", "x1", "x2", "cx", "cy"],
    [time, read, ...R.map((r) => r.word!)],
  );
  const clip = clipPlayer(root.querySelector<HTMLElement>(".br-vid"), EXAMPLE_CLIP, RATE);
  const w = changes();

  let t = 0; /* ms since this play started */
  let pass = -1;
  let destroyed = false;
  /* the reading: the sentence shown, the one it is fading to, and when */
  let shown = readAt(BRAIN_AT);
  let swapAt: number | null = null;
  /* the still picture's signals, walking toward the moment's */
  let S = levelsAt(BRAIN_AT);
  /* the second last handed to the 3D brain, and when */
  let fed = BRAIN_AT;
  let fedAt = -Infinity;

  const feed = (T: number, now: boolean) => {
    const q = Math.floor(T * 4) / 4;
    if (q === fed || (!now && t - fedAt < FEED)) return;
    fed = q;
    fedAt = t;
    onT?.(q);
  };
  let lastT = BRAIN_AT;
  /** Draws second T; `dt` (ms) walks the picture's warmth and fades the reading, null jumps to T. */
  const draw = (T: number, dt: number | null) => {
    lastT = T;
    w.put("t", tc(T), (v) => (time.textContent = v));
    w.put("bar", `${((T / CLIP) * 100).toFixed(2)}%`, (v) => (bar.style.width = v));
    const want = readAt(T);
    if (dt === null) {
      shown = want;
      swapAt = null;
    } else if (want !== shown && swapAt === null) swapAt = t + SWAP;
    if (swapAt !== null && t >= swapAt) {
      shown = readAt(T);
      swapAt = null;
    }
    w.put("read", READ[shown]![1], (v) => (read.textContent = v));
    w.put("sw", swapAt !== null, (v) => read.classList.toggle("sw", v));
    const x = X(T);
    const levels = levelsAt(T);
    R.forEach((r, k) => {
      const v = levels[k]!;
      w.put(`c${k}`, (x + 4).toFixed(2), (s) => r.clip!.setAttribute("width", s));
      w.put(`x${k}`, x.toFixed(2), (s) => {
        r.mk!.setAttribute("x1", s);
        r.mk!.setAttribute("x2", s);
        r.dot!.setAttribute("cx", s);
      });
      w.put(`y${k}`, Y(v).toFixed(2), (s) => r.dot!.setAttribute("cy", s));
      w.put(`e${k}`, restWord(v), (s) => (r.word!.textContent = s));
    });
    /* the picture's warmth walks toward the lines at a rate per second, so it reads the same on any screen */
    const k = dt === null ? 1 : 1 - Math.exp((-LERP * Math.min(50, dt)) / 1000);
    S = S.map((s, i) => s + (levels[i]! - s) * k);
    w.put("heat", heatOf(S).toFixed(3), (v) => fb.style.setProperty("--heat", v));
  };

  const clock = rafClock((dt) => {
    t += dt;
    const p = Math.floor(t / PASS);
    const f = t - p * PASS;
    if (p !== pass) {
      pass = p;
      clip.start();
    }
    if (f >= PLAY) clip.stop();
    const T = warp(Math.min(1, f / PLAY));
    draw(T, dt);
    feed(T, false);
  });
  const stop = () => {
    clock.stop();
    clip.stop();
  };

  return {
    play() {
      if (destroyed || clock.running) return;
      t = 0;
      pass = -1;
      fedAt = -Infinity;
      draw(0, null);
      feed(0, true);
      clock.start();
    },
    pause() {
      if (destroyed) return;
      stop();
      /* a reading half faded comes back at once, on the moment's sentence */
      if (swapAt !== null) {
        swapAt = t;
        draw(lastT, 0);
      }
    },
    finalFrame() {
      if (destroyed) return;
      stop();
      clip.drop();
      draw(BRAIN_AT, null);
      feed(BRAIN_AT, true);
    },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      clip.drop();
      w.forget();
      restore();
      feed(BRAIN_AT, true);
    },
  };
}
