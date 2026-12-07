/**
 * What holds attention: the Brain panel of the result of Nia's video, playing (result/brain-panel.tsx). Four signals,
 * each the modelled activity of one system against its own resting level (0 = rest), each a curve over the clip; while
 * the video is away from rest a coral line marks its moment on every curve and the line over the rows says the second
 * ("At 0:07 · the dashed line is at rest"). No sentence sums the signals up, as in the app. The still brain picture
 * warms with the signals (`--heat`); the app's 3D brain, once it draws, is handed the second (`onT`) and paints the same
 * four signals (brain-bold.ts). The small player above runs with them (result.tsx).
 *
 * One clock, on requestAnimationFrame: a pass plays the video's 29 seconds in 12 (the first three seconds stretched as
 * in the scroll panel), holds the page at rest for 1.8 s, then plays again. Made, it stands at 0:07, focus at its
 * highest (also its final frame). What moves every frame moves by transform or opacity.
 */
import { type Keys, SAMPLE } from "../../sample";
import { changes, CLIP, keep, rafClock, timecode } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";
import { compactOf } from "./result";
import { warp } from "./scroll-engine";

/** A pass: the video in PLAY ms, then the page at rest for HOLD. */
export const PLAY = 12000;
export const HOLD = 1800;
export const PASS = PLAY + HOLD;
/** The 3D brain is handed a new second at most this often (ms): it walks its surface between them itself. */
const FEED = 250;
/** How fast the still picture's warmth follows the signals (per second; the app's BOLD lerp). */
const LERP = 5.5;

/** A signal's level at second t: eased between its keys. */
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

/** The four signals, in the app's order, with the app's names and what each stands for (lib/result/brain-track.ts
    `BRAIN_SIGNALS`, brain-read.ts `SIGNAL_MEANING`). */
export const SIGNALS = [
  { name: "Eyes", what: "what there is to look at", keys: SAMPLE.attention.eyes },
  { name: "Focus", what: "how closely they follow", keys: SAMPLE.attention.focus },
  { name: "Feeling", what: "how much it moves them", keys: SAMPLE.attention.feeling },
  { name: "Wandering", what: "how far the mind drifts", keys: SAMPLE.attention.wandering },
].map((s) => ({ ...s, at: (t: number) => level(s.keys, t) }));

/** The moment the panel holds: focus at its highest (0:07). */
export const BRAIN_AT = SAMPLE.attention.focus.reduce((m, k) => (k[1] > m[1] ? k : m))[0];

/** The second the rows are read at: the app reads the playhead on quarter seconds (brain-panel.tsx). */
export const quarter = (T: number) => Math.min(CLIP, Math.floor(T * 4) / 4);
/** The small line over the rows (brain-read.ts `momentLine`) and the brain card's corner (brain-panel.tsx `corner`). */
export const momentLine = (t: number) => `At ${timecode(t)} · the dashed line is at rest`;
export const cornerAt = (t: number) => `At ${timecode(t)}`;
/** Where a level stands against rest, in the app's words (brain-read.ts `restWord`). */
export const restWord = (v: number) => (v > 0.06 ? "above rest" : v < -0.06 ? "below rest" : "at rest");
/** A signal's curve in its 116 x 34 row (brain-panel.tsx `SignalLine`): the clip across, rest half way down. */
export const SIG = { w: 116, h: 34 } as const;
export const X = (t: number) => (t / CLIP) * SIG.w;
export const Y = (v: number) => SIG.h / 2 - v * 13;
export const curveOf = (keys: Keys) => {
  let d = "";
  for (let t = 0; t <= CLIP + 0.001; t += 0.25) d += `${d ? "L" : "M"}${X(t).toFixed(2)} ${Y(level(keys, t)).toFixed(2)}`;
  return d;
};
/** Where a row's parts stand at second t: the ink's window and the curve inside it, the coral line, the dot. */
export function sigAt(keys: Keys, t: number) {
  const x = X(t);
  return {
    win: `translateX(${(x - SIG.w).toFixed(2)}px)`,
    past: `translateX(${(SIG.w - x).toFixed(2)}px)`,
    mk: `translateX(${x.toFixed(2)}px)`,
    dot: `translate(${x.toFixed(2)}px, ${Y(level(keys, t)).toFixed(2)}px)`,
  };
}
/** How warm the still brain is: what runs above rest, feeling counting a little less. */
export const heatOf = (S: readonly number[]) => {
  const up = (i: number) => Math.max(0, S[i] ?? 0);
  return Math.max(0.08, Math.min(1, (up(0) + up(1) + up(2) * 0.6 + up(3)) / 1.6));
};
export const levelsAt = (T: number) => SIGNALS.map((s) => s.at(T));

export function createBrain(root: HTMLElement, onT?: (t: number) => void): PanelEngine {
  const compact = compactOf(root);
  const moment = root.querySelector<HTMLElement>('[data-f="moment"]');
  const corner = root.querySelector<HTMLElement>('[data-f="at"]');
  const fb = root.querySelector<HTMLElement>(".br-fb");
  const R = [...root.querySelectorAll<HTMLElement>(".ax-sr")].map((row) => ({
    win: row.querySelector<HTMLElement>('[data-f="win"]'),
    past: row.querySelector<SVGElement>('[data-f="past"]'),
    mk: row.querySelector<HTMLElement>('[data-f="mk"]'),
    dot: row.querySelector<HTMLElement>('[data-f="dot"]'),
    word: row.querySelector("em"),
  }));
  if (!compact || !moment || !corner || !fb || R.length !== SIGNALS.length || R.some((r) => !r.win || !r.past || !r.mk || !r.dot || !r.word)) return NOOP_ENGINE;
  const restore = keep(
    [root, fb, corner, ...R.flatMap((r) => [r.win!, r.past!, r.mk!, r.dot!])],
    ["style", "data-moving"],
    [moment, corner, ...R.map((r) => r.word!)],
  );
  const w = changes();

  let t = 0; /* ms since this play started */
  let destroyed = false;
  /* the still picture's signals, walking toward the moment's */
  let S = levelsAt(BRAIN_AT);
  /* the second last handed to the 3D brain, and when */
  let fed = BRAIN_AT;
  let fedAt = -Infinity;

  const feed = (T: number, now: boolean) => {
    const q = quarter(T);
    if (q === fed || (!now && t - fedAt < FEED)) return;
    fed = q;
    fedAt = t;
    onT?.(q);
  };
  /** Draws second T; `resting` is the page at rest (the clip's end, no moment marked); `dt` (ms) walks the picture's
      warmth, null jumps to T. */
  const draw = (T: number, resting: boolean, dt: number | null) => {
    const at = resting ? CLIP : T;
    const q = quarter(at);
    w.put("moving", !resting, (v) => root.toggleAttribute("data-moving", v));
    compact.draw(at, resting);
    w.put("moment", momentLine(q), (v) => (moment.textContent = v));
    w.put("corner", resting ? "" : cornerAt(q), (v) => (corner.textContent = v));
    const levels = levelsAt(at);
    R.forEach((r, k) => {
      const p = sigAt(SIGNALS[k]!.keys, at);
      w.put(`x${k}`, p.win, (v) => {
        r.win!.style.transform = v;
        r.past!.style.transform = p.past;
        r.mk!.style.transform = p.mk;
      });
      w.put(`d${k}`, p.dot, (v) => (r.dot!.style.transform = v));
      w.put(`e${k}`, restWord(levels[k]!), (v) => (r.word!.textContent = v));
    });
    /* the picture's warmth walks toward the lines at a rate per second, so it reads the same on any screen */
    const k = dt === null ? 1 : 1 - Math.exp((-LERP * Math.min(50, dt)) / 1000);
    S = S.map((s, i) => s + (levels[i]! - s) * k);
    w.put("heat", heatOf(S).toFixed(3), (v) => fb.style.setProperty("--heat", v));
  };

  const clock = rafClock((dt) => {
    t += dt;
    const f = t % PASS;
    const resting = f >= PLAY;
    const T = resting ? CLIP : warp(f / PLAY);
    draw(T, resting, dt);
    feed(T, false);
  });

  return {
    play() {
      if (destroyed || clock.running) return;
      t = 0;
      fedAt = -Infinity;
      draw(0, false, null);
      feed(0, true);
      clock.start();
    },
    pause() {
      clock.stop();
    },
    finalFrame() {
      if (destroyed) return;
      clock.stop();
      draw(BRAIN_AT, false, null);
      feed(BRAIN_AT, true);
    },
    destroy() {
      if (destroyed) return;
      clock.stop();
      destroyed = true;
      w.forget();
      compact.restore();
      restore();
      feed(BRAIN_AT, true);
    },
  };
}
