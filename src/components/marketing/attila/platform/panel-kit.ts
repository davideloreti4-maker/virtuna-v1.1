import { ringDots, type RingLayout, type WedgeInput } from "@/lib/result/ring-layout";

import { NAMED, SCENES } from "../hero/film-script";
import { SAMPLE, type Group } from "../sample";

/*
 * What the landing's drawings of the app share: the example account read the way the app reads a run (its scenes, its
 * stored line, its groups at a moment, its sentence), the app's own geometry (gauges, the line, the ring), and the
 * players' small helpers.
 *
 * The rule (owner, 2026-12-06): the landing shows only what the app has, drawn the way the app draws it. So every
 * function here that draws or words something names the app file it mirrors, and `__tests__/app-words.test.ts` holds
 * the words to the app's own. The ring's layout is the app's function itself (`ringDots`: geometry only, no imports).
 */

export const NAME = SAMPLE.creator.name.split(" ")[0] ?? SAMPLE.creator.name;
export const CLIP = SAMPLE.clipSeconds;
/** The ten groups by share, largest first (a stable sort): the Audience page's order (audience-model `groupsOf`). */
export const BY_SHARE: readonly Group[] = [...SAMPLE.groups].sort((a, b) => b.share - a.share);
/** The first second whole groups are gone by (0:03). */
export const FIRST_GONE = Math.min(...BY_SHARE.flatMap((g) => (g.goneBy === null ? [] : [g.goneBy])));

/** Seconds as the app writes them (lib/result/format.ts `timecode`): `m:ss`, rounded to the whole second. */
export function timecode(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
/** The second a moment of the clip falls in ("0:02" for 2.9), kept inside the clip: the page's own captions. */
export const tc = (t: number) => `0:${String(Math.floor(Math.max(0, Math.min(CLIP, t)))).padStart(2, "0")}`;
export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** A count as a word ("four"), as the panels' labels for screen readers say it. */
export const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "A, B, C and D". */
export const listOf = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/* ── the run, as the result page reads it ───────────────────────────────────────────────────────────────────────── */

export { NAMED, SCENES };
/** The scene the sentence names: [0:02, 0:03). */
export const NAMED_SCENE = SCENES[NAMED]!;

/** The ten groups in the app's fixed order (persona-registry `ARCHETYPES`, by their names in result/group-names.ts):
    the order of the result's ring and of its rows. */
const APP_ORDER = ["Commenters", "Savers", "Silent viewers", "Sharers", "Fast scrollers", "Searchers", "Shoppers", "Niche experts", "Loyal followers", "From other niches"];
export const IN_APP_ORDER: readonly Group[] = [...SAMPLE.groups].sort((a, b) => APP_ORDER.indexOf(a.name) - APP_ORDER.indexOf(b.name));

/** Still watching once second `t` has passed: a group is gone, all at once, at the end of the scene it leaves in
    (lib/result/group-state.ts `groupsAt`). */
const here = (g: Group, t: number) => g.goneBy === null || t < g.goneBy;
/**
 * The stored line (lib/result/curve.ts `audienceOf`: `points`): 100% at 0:00, then one point at the END of each scene,
 * the share of the audience whose groups have not left by then. [seconds, percent].
 */
export const POINTS: readonly (readonly [number, number])[] = [
  [0, 100],
  ...SCENES.map(([, t1]) => [t1, IN_APP_ORDER.reduce((sum, g) => sum + (here(g, t1) ? g.share : 0), 0)] as const),
];
/** The line's value at a time: straight between two points (curve.ts `watchingAt`). */
export function watchingAt(t: number) {
  if (t <= 0) return POINTS[0]![1];
  for (let i = 1; i < POINTS.length; i++) {
    const [t1, v1] = POINTS[i]!;
    if (t <= t1) {
      const [t0, v0] = POINTS[i - 1]!;
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return POINTS.at(-1)![1];
}
/** The scene under a time: a border belongs to the scene that starts there, the end to the last (`sceneIndexAt`). */
export function sceneIndexAt(t: number) {
  const i = SCENES.findIndex(([, t1]) => t < t1);
  return i < 0 ? SCENES.length - 1 : i;
}
/** What the readout shows while the playhead moves: the STORED share at the end of the scene under it (`sceneEndShareAt`). */
export function sceneEndShareAt(t: number) {
  const i = sceneIndexAt(t);
  return { pct: Math.round(POINTS[i + 1]![1]), at: SCENES[i]![1], i };
}
/** How many of the 1,000 watch to the end (460): the last stored share times ten (lib/result/count.ts `endCount`). */
export const END = Math.round(POINTS.at(-1)![1] * 10);
/** The count at a moment (count.ts `countAt`): at rest the end's, else the line's value there. */
export const countAt = (t: number, resting: boolean) => (resting ? END : Math.round(watchingAt(t) * 10));
/** The words beside a count (count.ts `OF_VIEWERS`, `COUNT_WORDS`). */
export const OF_VIEWERS = "of 1,000";
export const COUNT_WORDS = { end: "watched to the end", now: "still watching" } as const;
/** The result's headline (lib/result/headline.ts): the share who watch to the end, as the gauge says it. */
export const HEADLINE = { value: Math.round(POINTS.at(-1)![1]), label: "watch to the end" } as const;

/** Everyone gone by the end of the named scene, as a plain fraction (lib/result/verdict.ts `part`). */
const part = (lost: number) => (lost >= 72 ? "Most" : lost >= 58 ? "Two thirds" : lost >= 42 ? "Half" : "A third");
/** The result's one sentence (verdict.ts `verdictOf`, a named scene that is not the first): "A third leave by 0:03." */
export const SENTENCE = `${part(Math.round(100 - POINTS[NAMED + 1]![1]))} leave by ${timecode(NAMED_SCENE[1])}.`;

export type RowLook = "watching" | "left" | "coral";
/**
 * A group's row at the playhead (result/audience-panel.tsx `rowItem`, group-state.ts `groupWord`): watching until its
 * scene ends, then "Left by 0:03"; coral only for the groups gone in the scene the sentence names. `heavy`: its one
 * viewer carries a tenth of the audience or more (the full-size dot).
 */
export function rowAt(g: Group, t: number): { look: RowLook; word: string; heavy: boolean } {
  const heavy = g.share >= 10;
  if (!here(g, t)) return { look: g.goneBy === NAMED_SCENE[1] ? "coral" : "left", word: `Left by ${timecode(g.goneBy ?? t)}`, heavy };
  return { look: "watching", word: t >= CLIP ? "To the end" : "Watching", heavy };
}
/** The rows under their headings (group-state.ts `groupSections`): who leaves, earliest first, then who stays. */
export const ROWS_LEFT: readonly Group[] = IN_APP_ORDER.filter((g) => g.goneBy !== null).sort((a, b) => (a.goneBy ?? 0) - (b.goneBy ?? 0));
export const ROWS_STAYED: readonly Group[] = IN_APP_ORDER.filter((g) => g.goneBy === null);
/** The ring's centre (audience-panel.tsx): the share that stayed at rest, else the stored share and its moment. */
export function ringCentreAt(t: number, resting: boolean) {
  if (resting) return { pct: HEADLINE.value, label: "stayed" };
  const at = sceneEndShareAt(t);
  return { pct: at.pct, label: `watching · ${timecode(at.at)}` };
}

/* ── the app's geometry ─────────────────────────────────────────────────────────────────────────────────────────── */

/** An arc on a circle, clockwise from `a0` to `a1` degrees, 0° pointing right (result/gauge.tsx `arcPath`). */
export function arcPath(m: number, r: number, a0: number, a1: number) {
  const at = (a: number) => [m + r * Math.cos((a * Math.PI) / 180), m + r * Math.sin((a * Math.PI) / 180)] as const;
  const [x0, y0] = at(a0);
  const [x1, y1] = at(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
/** Inter's ascent and content area per em: where a number's baseline sits in a gauge (gauge.tsx, answer-gauge.tsx). */
const ASCENT = 0.96875;
const CONTENT = 1.2109;
/** The small gauge at a size (thread-next/answer-gauge.tsx `measures`): a 270° arc from 135°, stroke 9.8% of the
    size, 1.5 inside the box; the number at 31% of the size on the centred line's baseline. */
export function smallGauge(size: number) {
  const stroke = +(size * 0.098).toFixed(1);
  const m = size / 2;
  const fontSize = Math.round(size * 0.31);
  return { size, stroke, m, d: arcPath(m, m - stroke / 2 - 1.5, 135, 405), fontSize, baseline: +(m + (ASCENT - CONTENT / 2) * fontSize).toFixed(2) };
}
/** The result's gauge at a size under 160 (result/gauge.tsx; 140 in the thread's video card): stroke 13, 10 inside
    the box, the box 0.88 of the size tall; the number, its "%", and the label's lines 1.24 of their size apart. */
export function bigGauge(size: number) {
  const stroke = 13;
  const m = size / 2;
  const height = Math.round(size * 0.88);
  const top = 0.3 * height;
  const number = Math.round(size * 0.31);
  const label = 11;
  const labelTop = top + number + 1;
  return {
    size,
    height,
    stroke,
    m,
    d: arcPath(m, m - stroke / 2 - 10, 135, 405),
    number,
    percent: Math.round(size * 0.14),
    numberBase: +(top + (1 - CONTENT) * number * 0.5 + ASCENT * number).toFixed(2),
    label,
    labelBase: +(labelTop + (21 - CONTENT * label) / 2 + ASCENT * label).toFixed(2),
    labelStep: +(label * 1.24).toFixed(2),
  };
}
/** A label in two lines of about equal length, "watch to" / "the end" (thread-next/video-answer.tsx `twoLines`). */
export function twoLines(label: string): string[] {
  const words = label.trim().split(/\s+/);
  if (words.length < 2) return [label.trim()];
  let best = 1;
  let bestLength = Infinity;
  for (let k = 1; k < words.length; k++) {
    const longer = Math.max(words.slice(0, k).join(" ").length, words.slice(k).join(" ").length);
    if (longer < bestLength) {
      bestLength = longer;
      best = k;
    }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

const f1 = (n: number) => n.toFixed(1);
/** The line's y for a share: 4 from the top at 100%, 4 from the bottom at 0% (result/curve.tsx `lineY`). */
export const lineY = (pct: number, height: number) => 4 + (1 - pct / 100) * (height - 8);
/** A polyline with its corners rounded 4, through every point (curve.tsx `roundedPolyline`). */
export function roundedPolyline(P: readonly (readonly [number, number])[], r = 4) {
  let d = `M${f1(P[0]![0])} ${f1(P[0]![1])}`;
  for (let i = 1; i < P.length - 1; i++) {
    const [x0, y0] = P[i - 1]!;
    const [x1, y1] = P[i]!;
    const [x2, y2] = P[i + 1]!;
    const l1 = Math.hypot(x1 - x0, y1 - y0);
    const l2 = Math.hypot(x2 - x1, y2 - y1);
    const k = Math.min(r, l1 / 2, l2 / 2);
    if (!(k > 0)) {
      d += `L${f1(x1)} ${f1(y1)}`;
      continue;
    }
    d += `L${f1(x1 - ((x1 - x0) / l1) * k)} ${f1(y1 - ((y1 - y0) / l1) * k)}Q${f1(x1)} ${f1(y1)} ${f1(x1 + ((x2 - x1) / l2) * k)} ${f1(y1 + ((y2 - y1) / l2) * k)}`;
  }
  const [xe, ye] = P.at(-1)!;
  return `${d}L${f1(xe)} ${f1(ye)}`;
}
/**
 * The result page's line in a `W` x `H` plot (curve.tsx `geometryOf`): the rounded line through the stored points, its
 * base 4 above the bottom, the fill under it, a tick at each scene border, and the named scene's band (8 wide at
 * least) and the stretch of the line drawn coral.
 */
export function lineAt(W: number, H: number) {
  const x = (t: number) => (t / CLIP) * W;
  const line = roundedPolyline(POINTS.map(([t, pct]) => [x(t), lineY(pct, H)] as const));
  const base = H - 4;
  const [a, b] = [x(NAMED_SCENE[0]), x(NAMED_SCENE[1])];
  const bandW = Math.max(8, b - a);
  return {
    line,
    base,
    fill: `${line}L${f1(W)} ${base}L0 ${base}Z`,
    ticks: SCENES.slice(1).map(([t0]) => f1(x(t0))),
    band: { x: f1(a - (bandW - (b - a)) / 2), width: f1(bandW) },
    clip: { x: f1(a), width: f1(b - a) },
    /** the dot: at the end of scene `i`, on its stored value (the clip's end at rest) */
    dot: (i: number) => ({ x: x(POINTS[i + 1]![0]), y: lineY(POINTS[i + 1]![1], H) }),
    x,
  };
}

const f2 = (n: number) => n.toFixed(2);
/** A smooth line through the points that never overshoots them (thread-next/mini-curve.tsx `monotonePath`). */
function monotonePath(xs: readonly number[], ys: readonly number[]) {
  const n = xs.length;
  let p = `M${f2(xs[0]!)} ${f2(ys[0]!)}`;
  if (n < 2) return p;
  const d: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1]! - xs[i]!;
    d[i] = dx === 0 ? 0 : (ys[i + 1]! - ys[i]!) / dx;
  }
  m[0] = d[0]!;
  m[n - 1] = d[n - 2]!;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / d[i]!;
    const b = m[i + 1]! / d[i]!;
    const h = Math.hypot(a, b);
    if (h > 3) {
      m[i] = (3 * a * d[i]!) / h;
      m[i + 1] = (3 * b * d[i]!) / h;
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1]! - xs[i]!) / 3;
    p += `C${f2(xs[i]! + h)} ${f2(ys[i]! + m[i]! * h)} ${f2(xs[i + 1]! - h)} ${f2(ys[i + 1]! - m[i + 1]! * h)} ${f2(xs[i + 1]!)} ${f2(ys[i + 1]!)}`;
  }
  return p;
}
/**
 * The thread's video card's small line in a `W` x `H` box (mini-curve.tsx): smooth through the stored points, 3 inside
 * the top and bottom; the area under it; a base line and a tick at each scene border; the named scene's band (12 wide
 * at least, kept inside the box) and the line drawn coral inside it.
 */
export function miniCurveAt(W: number, H: number) {
  const x = (t: number) => (Math.max(0, Math.min(CLIP, t)) / CLIP) * W;
  const y = (pct: number) => 3 + (1 - pct / 100) * (H - 6);
  const line = monotonePath(POINTS.map(([t]) => x(t)), POINTS.map(([, pct]) => y(pct)));
  const base = H - 1;
  let [x0, x1] = [x(NAMED_SCENE[0]), x(NAMED_SCENE[1])];
  if (x1 - x0 < 12 && W > 12) {
    x0 = Math.max(0, Math.min(W - 12, (x0 + x1) / 2 - 6));
    x1 = x0 + 12;
  }
  return {
    line,
    base,
    fill: `${line}L${f2(W)} ${base}L0 ${base}Z`,
    baseLine: `M0 ${H - 0.5}H${f2(W)}`,
    ticks: POINTS.slice(1, -1).map(([t]) => `M${f2(x(t))} ${H - 6}V${base}`),
    band: { x: f2(x0), width: f2(x1 - x0) },
  };
}

/** One zero-length line per dot: with round caps each draws a circle, so one short path holds a wedge's dots. */
export const dotsPath = (dots: readonly { x: number; y: number }[]) => dots.map((d) => `M${d.x} ${d.y}h0`).join("");
/**
 * The audience ring's dots (lib/result/ring-layout.ts `ringDots`, the app's own function): 1,000 dots, one wedge per
 * group as wide as its share, between an inner and an outer radius. The Audience page's ring is `{ r1: 62, R: 138 }`
 * with the groups largest first (audience-model `AUDIENCE_RING`); the result's is `{ r1: 56, R: 124 }` side by side
 * and `{ r1: 74, R: 158 }` stacked, in the app's order (audience-panel.tsx).
 */
export function ringOf(
  groups: readonly Pick<Group, "name" | "share">[],
  ring: { r1: number; R: number; n?: number; gapDeg?: number; pad?: number },
): RingLayout {
  return ringDots(
    groups.map((g): WedgeInput => ({ group: g.name as WedgeInput["group"], weight: g.share, present: true })),
    ring,
  );
}
export const AUDIENCE_RING = { r1: 62, R: 138 } as const;
export const RESULT_RING = { side: { r1: 56, R: 124 }, stacked: { r1: 74, R: 158 } } as const;

/** "5.2×" under ten, "40×" from ten (lib/multiple-words.ts `timesLabel`). */
export const timesLabel = (m: number) => `${m >= 10 ? Math.round(m) : Number(m.toFixed(1))}×`;
/** A view count as the cards write it (multiple-words.ts `viewsLabel`): "58.2K", "154K", "1.2M". */
export function viewsLabel(views: number) {
  const trim = (n: number) => String(Number(n.toFixed(1)));
  if (views >= 100_000 && views < 1_000_000) {
    const thousands = Math.round(views / 1000);
    return thousands < 1000 ? `${thousands}K` : "1M";
  }
  if (views >= 1_000_000_000) return `${trim(views / 1_000_000_000)}B`;
  if (views >= 1_000_000) return `${trim(views / 1_000_000)}M`;
  if (views >= 1_000) return `${trim(views / 1_000)}K`;
  return views.toLocaleString("en-US");
}

/* ── for the players ────────────────────────────────────────────────────────────────────────────────────────────── */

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
