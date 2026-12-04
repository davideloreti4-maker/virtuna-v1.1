/**
 * Panel 2, the second they scroll: Nia's video playing to her 1,000 viewers, the ten groups as blocks of dots leaving
 * as it plays (a port of the prototype's s5.js panel 2). Ink = still watching, coral = just left, pale = gone. The
 * count, the clock and one line under the rows say what is happening.
 *
 * One clock, on requestAnimationFrame: a pass plays the video's 29 seconds in 11 (the first three, the story, get 36%
 * of the time), holds the end for 3, then starts again. Each viewer leaves at a second read off the curve. The DOM is
 * written only when something changes.
 */
import { SAMPLE } from "../../sample";
import { BY_SHARE, CLIP, countWord, dotsPath, END, FIRST_GONE, fmt, listOf, tc } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";

/** A pass: the video's 29 seconds in DUR, then the end held; the rows dim for the last DIM of the hold (ms). */
export const DUR = 11000;
export const PASS = DUR + 3000;
const DIM = 260;
/** A viewer stays coral this long after leaving (video seconds). */
const HOT = 1.4;
/** From here the count says "watched to the end" (video seconds). */
const END_AT = CLIP - 0.4;
/** The example clip, played at the speed that makes its 9 seconds last the pass. */
export const CLIP_SRC = "/landing/creator.mp4";
const RATE = 9 / 11;

/** A moment of the pass (0..1) as a second of the video. */
export const warp = (k: number) => (k < 0.36 ? (k / 0.36) * 3.3 : 3.3 + ((k - 0.36) / 0.64) * (CLIP - 3.3));

/** The seconds the groups are gone by (0:03, 0:07, 0:17). */
const GONE_BY = [...new Set(BY_SHARE.flatMap((g) => (g.goneBy === null ? [] : [g.goneBy])))].sort((a, b) => a - b);

type Row = { name: string; n: number; by: number | null; leave: number[]; cells: [number, number][] };
/** The ten groups by share, each with the second every one of its viewers leaves: those gone in each second (the
    curve) are handed out in the order the groups go, the first to go taking turns. */
export const ROWS: readonly Row[] = (() => {
  const rows: Row[] = BY_SHARE.map((g) => {
    const n = g.share * 10;
    /* five viewers to a column, so every group is a whole block */
    const cells = Array.from({ length: n }, (_, k): [number, number] => [Math.floor(k / 5) + 0.5, (k % 5) + 0.5]);
    return { name: g.name, n, by: g.goneBy, leave: [], cells };
  });
  const queue: Row[] = [];
  const early = rows.filter((r) => r.by === FIRST_GONE);
  const most = Math.max(...early.map((r) => r.n));
  for (let i = 0; i < most; i++)
    early.forEach((r) => {
      if (i < r.n) queue.push(r);
    });
  GONE_BY.filter((by) => by > FIRST_GONE).forEach((by) => rows.filter((r) => r.by === by).forEach((r) => queue.push(...Array<Row>(r.n).fill(r))));
  const curve = SAMPLE.curve;
  let k = 0;
  for (let s = 1; s < curve.length; s++) {
    const add = Math.round((1 - curve[s]!) * 1000) - k;
    for (let j = 0; j < add && k < queue.length; j++, k++) {
      const r = queue[k]!;
      r.leave.push(Math.min(r.by ?? CLIP, s - 1 + (j + 1) / add));
    }
  }
  for (; k < queue.length; k++) queue[k]!.leave.push(queue[k]!.by ?? CLIP);
  rows.forEach((r) => r.leave.sort((a, b) => a - b));
  return rows;
})();
/** The widest block, in columns of five. */
export const COLS = Math.ceil(Math.max(...ROWS.map((r) => r.n)) / 5);

/** A row at second T: still watching, and of those gone, how many only just left. */
export function rowAt(r: Row, T: number) {
  let gone = 0;
  while (gone < r.leave.length && r.leave[gone]! <= T) gone++;
  let hot = 0;
  for (let i = gone - 1; i >= 0 && T - r.leave[i]! < HOT; i--) hot++;
  return { here: r.n - gone, hot, gone };
}
export const rowPaths = (r: Row, here: number, hot: number) => ({
  ink: dotsPath(r.cells.slice(0, here)),
  hot: dotsPath(r.cells.slice(here, here + hot)),
  gone: dotsPath(r.cells.slice(here + hot)),
});
export const rowLabel = (r: Row, here: number) => (here === 0 ? `Left by ${tc(r.by ?? CLIP)}` : String(here));

/* who is gone at each second the groups go, in the rows' order */
const named = (by: number) => ROWS.filter((r) => r.by === by).map((r) => r.name);
/** The line under the rows: [from second, its time, what it says]. */
export const SAY: readonly (readonly [number, string, string])[] = [
  [0, "", "Everyone is watching."],
  ...GONE_BY.map((by): [number, string, string] => {
    const names = named(by);
    return [by, tc(by), `${listOf(names)} ${names.length > 1 ? "are gone" : "have left"}.`];
  }),
  [END_AT, tc(CLIP), `${END} watched to the end. To keep the first ${countWord(named(FIRST_GONE).length)} groups, show the food before you say hello.`],
];
const sayAt = (T: number) => SAY.reduce((i, [at], j) => (T >= at ? j : i), 0);

/** The head and the line at second T. */
export function headAt(T: number) {
  const t = Math.min(CLIP, T);
  const [, at, say] = SAY[sayAt(T)]!;
  return {
    time: tc(t),
    bar: `${((t / CLIP) * 100).toFixed(2)}%`,
    line: `of 1,000 ${T >= END_AT ? "watched to the end" : "still watching"}`,
    at,
    say,
  };
}

export function createScroll(root: HTMLElement): PanelEngine {
  const box = root.querySelector<HTMLElement>(".dp-rows");
  const vidBox = root.querySelector<HTMLElement>(".dp-vid");
  const [count, line, time, bar, at, say] = ["n", "ns", "t", "bar", "at", "say"].map((k) => root.querySelector<HTMLElement>(`[data-f="${k}"]`));
  const R = [...root.querySelectorAll<HTMLElement>(".dp-r")].map((el, i) => ({
    row: ROWS[i]!,
    s: el.querySelector<HTMLElement>(".s"),
    ink: el.querySelector('[data-f="ink"]'),
    hot: el.querySelector('[data-f="hot"]'),
    gone: el.querySelector('[data-f="gone"]'),
  }));
  if (!box || !count || !line || !time || !bar || !at || !say || R.length !== ROWS.length || R.some((r) => !r.s || !r.ink || !r.hot || !r.gone))
    return NOOP_ENGINE;
  const boxStyle = box.getAttribute("style");
  const barStyle = bar.getAttribute("style");

  /* one value per name: the DOM is touched only when a state changes */
  let cur: Record<string, string | number | boolean> = {};
  const put = <V extends string | number | boolean>(k: string, v: V, fn: (v: V) => void) => {
    if (cur[k] !== v) {
      cur[k] = v;
      fn(v);
    }
  };

  const draw = (T: number) => {
    let total = 0;
    R.forEach((r, i) => {
      const { here, hot, gone } = rowAt(r.row, T);
      total += here;
      put(`r${i}`, gone * 1000 + hot, () => {
        const p = rowPaths(r.row, here, hot);
        r.ink!.setAttribute("d", p.ink);
        r.hot!.setAttribute("d", p.hot);
        r.gone!.setAttribute("d", p.gone);
        r.s!.textContent = rowLabel(r.row, here);
        r.s!.classList.toggle("out", here === 0);
      });
    });
    const h = headAt(T);
    put("n", fmt(total), (v) => (count.textContent = v));
    put("ns", h.line, (v) => (line.textContent = v));
    put("t", h.time, (v) => (time.textContent = v));
    put("bar", h.bar, (v) => (bar.style.width = v));
    put("at", h.at, (v) => (at.textContent = v));
    put("say", h.say, (v) => (say.textContent = v));
  };
  const dim = (on: boolean) => put("dim", on, (v) => (box.style.opacity = v ? "0.2" : ""));

  /* the clip: made on the first pass (so a still page never loads it), started from the top at every pass */
  let vid: HTMLVideoElement | null = null;
  let vidOn = false;
  const shown = () => vid?.classList.add("on");
  const startVid = () => {
    if (!vidBox) return;
    if (!vid) {
      vid = document.createElement("video");
      vid.muted = true;
      vid.defaultMuted = true;
      vid.playsInline = true;
      vid.preload = "auto";
      vid.setAttribute("aria-hidden", "true");
      vid.addEventListener("playing", shown);
      vid.src = CLIP_SRC;
      vidBox.append(vid);
    }
    vid.loop = false;
    vid.defaultPlaybackRate = RATE;
    vid.playbackRate = RATE;
    try {
      vid.currentTime = 0;
    } catch {
      /* not loaded yet: it plays from the top anyway */
    }
    vidOn = true;
    void vid.play()?.catch(() => {});
  };
  const stopVid = () => {
    if (vid && vidOn) vid.pause();
    vidOn = false;
  };
  const dropVid = () => {
    stopVid();
    if (!vid) return;
    vid.removeEventListener("playing", shown);
    vid.removeAttribute("src");
    vid.remove();
    vid = null;
  };

  let t = 0; /* the clock, ms; play() starts a pass from the top, as the prototype does */
  let pass = -1;
  let running = false;
  let destroyed = false;
  let raf = 0;
  let last: number | null = null;

  const frame = (now: number) => {
    raf = 0;
    if (!running) return;
    let dt = last == null ? 0 : now - last;
    last = now;
    if (dt > 250) dt = 0; /* asleep: the pass waits */
    t += dt;
    const p = Math.floor(t / PASS);
    const f = t - p * PASS;
    if (p !== pass) {
      pass = p;
      startVid();
    }
    if (f >= DUR) stopVid();
    dim(f > PASS - DIM);
    draw(warp(Math.min(1, f / DUR)));
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = null;
    stopVid();
    dim(false);
  };

  /* made, it waits at the start: everyone watching */
  draw(0);

  return {
    play() {
      if (destroyed || running) return;
      running = true;
      t = 0;
      pass = -1;
      raf = requestAnimationFrame(frame);
    },
    pause() {
      if (!destroyed) stop();
    },
    finalFrame() {
      if (destroyed) return;
      stop();
      dropVid();
      draw(CLIP);
    },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      dropVid();
      /* back to the server's markup: the last frame */
      cur = {};
      draw(CLIP);
      if (boxStyle === null) box.removeAttribute("style");
      else box.setAttribute("style", boxStyle);
      if (barStyle === null) bar.removeAttribute("style");
      else bar.setAttribute("style", barStyle);
    },
  };
}
