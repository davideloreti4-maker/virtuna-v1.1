import { SAMPLE, type Group } from "../sample";

/*
 * What the platform's panels share: the example account read the way the panels show it, and the prototype's small
 * helpers (s5.js: timecodes, counts, its seeded random numbers), plus dots drawn as SVG paths.
 */

export const NAME = SAMPLE.creator.name.split(" ")[0] ?? SAMPLE.creator.name;
export const CLIP = SAMPLE.clipSeconds;
/** How many of the 1,000 watch to the end (460). */
export const END = Math.round((SAMPLE.curve.at(-1) ?? 0) * 1000);
/** The ten groups by share, largest first (a stable sort: the prototype's panel order). */
export const BY_SHARE: readonly Group[] = [...SAMPLE.groups].sort((a, b) => b.share - a.share);
/** The first second whole groups are gone by (0:03). */
export const FIRST_GONE = Math.min(...BY_SHARE.flatMap((g) => (g.goneBy === null ? [] : [g.goneBy])));

export const tc = (t: number) => `0:${String(Math.floor(Math.max(0, Math.min(CLIP, t)))).padStart(2, "0")}`;
export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** A count as a word ("four"), as the panels' sentences say it. */
export const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "A, B, C and D". */
export const listOf = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The prototype's seeded random numbers (s5.js `rnd`), so a shuffled picture is the same picture every time. */
export function rnd(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** One zero-length line per dot: with round caps each draws a circle, so a few paths hold a thousand dots. */
export const dotsPath = (cells: readonly (readonly [number, number])[]) => cells.map(([x, y]) => `M${x} ${y}h0`).join("");

/* ── for the engines (panels 3 to 6) ─────────────────────────────────────────────────────────────────────────────── */

/** One slot per key: `put` writes only when the value changed, so a frame touches the DOM only where something moved.
    `forget()` makes the next `put` of every key write again. */
export function changes() {
  let cur = new Map<string, unknown>();
  return {
    put<V>(key: string, v: V, write: (v: V) => void) {
      if (cur.has(key) && cur.get(key) === v) return;
      cur.set(key, v);
      write(v);
    },
    forget() {
      cur = new Map();
    },
  };
}

/** What the server rendered on these elements (the attributes named, and the text of those in `texts`): the returned
    function puts it back exactly, for `destroy()`. */
export function keep(els: readonly Element[], names: readonly string[], texts: readonly Element[] = []) {
  const attrs = els.map((el) => names.map((n) => [n, el.getAttribute(n)] as const));
  const words = texts.map((el) => el.textContent);
  return () => {
    els.forEach((el, i) => attrs[i]!.forEach(([n, v]) => (v === null ? el.removeAttribute(n) : el.setAttribute(n, v))));
    texts.forEach((el, i) => (el.textContent = words[i]!));
  };
}

/** Runs `fn` with these elements' transitions off, so what it changes lands at once (a reset, a jump to the end), then
    gives the transitions back once the change is laid out. */
export function atOnce(root: HTMLElement, els: readonly (HTMLElement | SVGElement)[], fn: () => void) {
  els.forEach((el) => (el.style.transition = "none"));
  fn();
  void root.offsetHeight;
  els.forEach((el) => (el.style.transition = ""));
}

/** A panel's clip (`src`, muted, inline, at `rate`) laid over its poster in `box`: made on the first start, so a still
    page never loads it; shown once it really plays; started from the top at every start. */
export function clipPlayer(box: HTMLElement | null, src: string, rate: number) {
  let vid: HTMLVideoElement | null = null;
  let on = false;
  const shown = () => vid?.classList.add("on");
  const stop = () => {
    if (vid && on) vid.pause();
    on = false;
  };
  return {
    start() {
      if (!box) return;
      if (!vid) {
        vid = document.createElement("video");
        vid.muted = true;
        vid.defaultMuted = true;
        vid.playsInline = true;
        vid.preload = "auto";
        vid.setAttribute("aria-hidden", "true");
        vid.addEventListener("playing", shown);
        vid.src = src;
        box.append(vid);
      }
      vid.loop = false;
      vid.defaultPlaybackRate = rate;
      vid.playbackRate = rate;
      try {
        vid.currentTime = 0;
      } catch {
        /* not loaded yet: it plays from the top anyway */
      }
      on = true;
      void vid.play()?.catch(() => {});
    },
    stop,
    /** Takes the clip out (its poster shows again). */
    drop() {
      stop();
      if (!vid) return;
      vid.removeEventListener("playing", shown);
      vid.removeAttribute("src");
      vid.remove();
      vid = null;
    },
  };
}

/**
 * A panel's clock on requestAnimationFrame: `frame(dt)` runs every frame while it runs, with the milliseconds since
 * the last frame (0 on the first; a frame after a long sleep counts 0 too, so the panel waits instead of jumping).
 */
export function rafClock(frame: (dt: number) => void) {
  let raf = 0;
  let last: number | null = null;
  let running = false;
  const tick = (now: number) => {
    raf = 0;
    if (!running) return;
    let dt = last == null ? 0 : now - last;
    last = now;
    if (dt > 250) dt = 0;
    frame(dt);
    if (running) raf = requestAnimationFrame(tick);
  };
  return {
    get running() {
      return running;
    },
    start() {
      if (running) return;
      running = true;
      last = null;
      raf = requestAnimationFrame(tick);
    },
    stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = null;
    },
  };
}
