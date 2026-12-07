/**
 * The hero film's screen as HTML strings: the app's result page for the example account, finished and at rest with the
 * Audience tab open. Pure: data in, strings out. hero.tsx writes them into the window on the server, so the first frame
 * is the whole result before any script; film-engine.ts then moves the same nodes (it never rebuilds them).
 *
 * Drawn the way the app draws it, in its design px and its dark look: result-header, first-block (WideFrame / FirstCard /
 * LineFrame), player, viewer-count, moment, curve, scene-strip, panel-switch, audience-panel + audience-ring,
 * brain-panel (src/components/result/**), and on a phone the shell's pushed header (shell/pushed-header.tsx).
 * Two layouts: `d` = the app's wide window (the page whole), else its phone screen down to the sentence row.
 */
import { EXAMPLE_CLIP, EXAMPLE_CLIP_FIRST, EXAMPLE_CLIP_MOMENT } from "../sample";
import {
  centreAt,
  GROUPS,
  LEFT,
  lineY,
  lookOf,
  momentLine,
  PLOT,
  restWord,
  SCENE_LINE,
  SENTENCE,
  SIG,
  SIG_W,
  SPOKEN,
  STAYED,
  stayedWord,
  TITLE,
  wordOf,
  type RingGroup,
} from "./film-data";
import { CLIP, countAt, countWords, CURVE, fmt, NAMED, SCENES, tcode } from "./film-script";

/** Where the film's pictures are served (public/landing; change them here only). */
export const PICS = {
  clip: EXAMPLE_CLIP,
  /** the tile's picture at rest: the clip's first frame, the one the clip plays on from */
  poster: EXAMPLE_CLIP_FIRST,
  /** a scene's frame: seven evenly spaced frames of the clip */
  scene: (k: number) => `/landing/vf-s${k}.webp`,
  /** the named scene's frame (0:02) */
  moment: EXAMPLE_CLIP_MOMENT,
  /** the app's 3D brain in its dark porcelain look, at rest and at 0:07, on a transparent ground (the stage is CSS) */
  brainRest: "/landing/hf-brain-rest.webp",
  brainLit: "/landing/hf-brain-at7.webp",
} as const;
/** The files' own sizes, written on each <img> (every box below also fixes its size in hero.module.css). */
const WH = {
  poster: 'width="432" height="768"',
  scene: 'width="144" height="256"',
  moment: 'width="360" height="640"',
  brain: 'width="502" height="384"',
} as const;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => String(Math.round(n * 100) / 100);

/* ── the app's glyphs: the shell's line icons (shell/icons.tsx: 24 x 24, stroke 1.75) and the player's filled marks ── */
const ic = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  back: '<path d="m14.5 6-6 6 6 6"/>',
  compose: '<path d="M12 5H7.5A2.5 2.5 0 0 0 5 7.5v9A2.5 2.5 0 0 0 7.5 19h9a2.5 2.5 0 0 0 2.5-2.5V12"/><path d="M17.7 4.3a1.8 1.8 0 0 1 2.5 2.5L12.5 14.5l-3.2.7.7-3.2z"/>',
} as const;
const glyph = (cls: string, d: string) => `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;
const PLAY = '<path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z"/>';
const PAUSE = '<rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/>';

/* ── the line (curve.tsx): rounded corners of 4, the named scene's band and coral, the fill, the ticks, the playhead
   (drawn only while the video plays) and the dot ── */
const rpoly = (P: readonly (readonly [number, number])[], r = 4) => {
  const [x00, y00] = P[0]!;
  let d = `M${f1(x00)} ${f1(y00)}`;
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
  const [xe, ye] = P[P.length - 1]!;
  return `${d}L${f1(xe)} ${f1(ye)}`;
};
const plotSvg = (id: string, W: number, H: number) => {
  const x = (t: number) => (t / CLIP) * W;
  const line = rpoly(CURVE.map((v, t) => [x(t), lineY(v * 100, H)] as const));
  const base = H - 4;
  const [n0, n1] = SCENES[NAMED]!;
  const a = x(n0);
  const b = x(n1);
  const bw = Math.max(8, b - a);
  return (
    `<svg class="vf-curve" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><path id="${id}l" d="${line}"/><clipPath id="${id}c"><rect x="${f1(a)}" y="-6" width="${f1(b - a)}" height="${H + 12}"/></clipPath></defs>` +
    `<path d="M0 ${base}H${W}" stroke="var(--fx-line)"/>` +
    `<rect x="${f1(a - (bw - (b - a)) / 2)}" y="0" width="${f1(bw)}" height="${base}" rx="3" fill="var(--fx-below-soft)"/>` +
    `<path d="${line}L${f1(x(CLIP))} ${base}L0 ${base}Z" fill="var(--fx-sunk)"/>` +
    SCENES.slice(1)
      .map(([t0]) => `<path d="M${f1(x(t0))} ${base}v-5" stroke="var(--fx-ink3)" stroke-width="1"/>`)
      .join("") +
    `<use href="#${id}l" fill="none" stroke="var(--fx-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<use href="#${id}l" fill="none" stroke="var(--fx-below)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#${id}c)"/>` +
    `<path class="hf-ph" d="M0 0V${H}" stroke="var(--fx-ink)" stroke-width="1.5"/>` +
    `<circle class="vf-dt" cx="${f1(x(CLIP))}" cy="${f1(lineY((CURVE[CLIP] ?? 0) * 100, H))}" r="4.5" fill="var(--fx-ink)" stroke="var(--fx-card)" stroke-width="2"/></svg>`
  );
};
/* the strip (scene-strip.tsx): one tile per scene on the line's time axis, its frame repeated; the named one marked */
const stripHtml = (W: number, H: number) => {
  const x = (t: number) => (t / CLIP) * W;
  const last = SCENES.length - 1;
  return `<div class="vf-sr" style="width:${W}px;height:${H}px">${SCENES.map(([t0, t1], k) => {
    const w = Math.max(5, x(t1) - x(t0) - (k < last ? 3 : 0));
    const n = Math.max(1, Math.round(w / (H * 0.62)));
    return `<div style="left:${f1(x(t0))}px;width:${f1(w)}px"><div class="vf-st">${Array.from({ length: n }, () => `<img src="${PICS.scene(k)}" ${WH.scene} alt="">`).join("")}</div>${k === NAMED ? '<span class="vf-mk"></span>' : ""}</div>`;
  }).join("")}</div>`;
};
/* LineFrame (first-block.tsx): the plot with the playhead's readout over it, the strip 8 under it, the two times */
const lineFrame = (id: string, { w, h, strip }: { w: number; h: number; strip: number }) =>
  `<div class="vf-lf" style="width:${w}px"><div class="vf-plot" style="height:${h}px">${plotSvg(id, w, h)}<span class="hf-chip"></span></div>` +
  `<div class="vf-ss">${stripHtml(w, strip)}</div><div class="vf-tm"><span>${tcode(0)}</span><span>${tcode(CLIP)}</span></div></div>`;
/* the tile (player.tsx): the clip's first frame and the play mark. The picture stays painted for good: the engine lays
   the clip over it and shows the clip only while it holds the frame the film wants, so the tile is never empty. While
   it plays, on a wide window, the mark stays as Pause. backdrop-filter is written inline: the CSS pipeline here drops
   it from stylesheets. */
const tile = () =>
  `<div class="vf-tile"><img class="vf-pic" src="${PICS.poster}" ${WH.poster} alt=""><span class="vf-shade"></span>` +
  `<span class="vf-pm" style="-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)">${glyph("vf-gp", PLAY)}${glyph("vf-gs", PAUSE)}</span></div>`;
/* the count under the tile (viewer-count.tsx): the number and its words on one baseline */
const under = () =>
  `<div class="vf-un"><p class="vf-ct"><span class="vf-n">${fmt(countAt(-1))}</span> <span class="vf-w">${countWords(-1)}</span></p></div>`;
/* the moment (moment.tsx): the named scene's frame with a small play mark, the sentence, what happens in the scene (two
   lines at most) and the words said in it, in quotes (three lines at most) */
const moment = () =>
  `<div class="vf-mo"><span class="vf-mf"><img src="${PICS.moment}" ${WH.moment} alt=""><span>${glyph("vf-gp", PLAY)}</span></span>` +
  `<span class="vf-mx"><b>${esc(SENTENCE)}</b><span>${esc(SCENE_LINE)}</span><span>“${esc(SPOKEN)}”</span></span></div>`;
/* Brain · Engagement · Audience (panel-switch.tsx) */
const tabs = () => '<div class="vf-tabs"><span>Brain</span><span>Engagement</span><span class="on">Audience</span></div>';

/* ── Audience (audience-panel.tsx, side by side: the ring's card and the rows' card, 1 : 1.15) ── */

/* ring-layout.ts `ringDots`: 1,000 dots in one wedge per group, as wide as its share, on rows between r1 and R at one
   pitch. Each row of a wedge comes back as its radius, its dots and the wedge's angles. */
const ringRows = (ws: readonly number[], r1: number, R: number, n = 1000, gapDeg = 2.6, pad = 10) => {
  const size = Math.ceil(2 * R + pad);
  const gap = (gapDeg * Math.PI) / 180;
  const span = 2 * Math.PI - ws.length * gap;
  const tot = ws.reduce((a, b) => a + b, 0);
  const th = (w: number) => (span * w) / tot;
  const exact = ws.map((w) => (w / tot) * n);
  const counts = exact.map(Math.floor);
  let rest = n - counts.reduce((a, b) => a + b, 0);
  for (const { i } of exact.map((e, i) => ({ i, f: e - Math.floor(e) })).sort((a, b) => b.f - a.f || a.i - b.i)) {
    if (rest <= 0) break;
    counts[i]!++;
    rest--;
  }
  const rowsFor = (q: number) => {
    const m = Math.max(2, Math.round((R - r1) / (q * 0.9)));
    return Array.from({ length: m }, (_, j) => r1 + ((j + 0.5) * (R - r1)) / m);
  };
  const perRow = (t: number, rows: number[], q: number) => rows.map((r) => Math.max(1, Math.round((t * r) / q)));
  const count = (q: number) => {
    const rows = rowsFor(q);
    return ws.reduce((t, w) => t + perRow(th(w), rows, q).reduce((a, b) => a + b, 0), 0);
  };
  let lo = 1;
  let hi = 40;
  for (let i = 0; i < 44; i++) {
    const q = (lo + hi) / 2;
    if (count(q) > n) lo = q;
    else hi = q;
  }
  const pitch = hi;
  const rows = rowsFor(pitch);
  let a0 = -Math.PI / 2 + gap / 2;
  const wedges = ws.map((w, g) => {
    const t = th(w);
    const ns = perRow(t, rows, pitch);
    let diff = counts[g]! - ns.reduce((a, b) => a + b, 0);
    let j = rows.length - 1;
    while (diff !== 0) {
      const sg = Math.sign(diff);
      if (sg > 0 || ns[j]! > 0) {
        ns[j]! += sg;
        diff -= sg;
      }
      j = j > 0 ? j - 1 : rows.length - 1;
    }
    const from = a0;
    a0 += t + gap;
    return { from, to: from + t, rows: rows.map((r, k) => ({ r, n: ns[k]! })) };
  });
  return { size, dotR: Math.round(pitch * 0.31 * 100) / 100, wedges };
};
/**
 * The ring's dots (audience-ring.tsx draws each as a circle; the same circles here, written short). A row of a wedge
 * holds n dots evenly along its arc, the first half a step in. It is one arc from the first dot to the wedge's end,
 * n - 0.5 steps long, stroked with dashes of no length a step apart under round caps: each dash is a dot as wide as the
 * stroke. A thousand dots in about 130 short paths instead of 60 kB of circles.
 */
export const ringSvg = (groups: readonly RingGroup[], r1: number, R: number) => {
  const L = ringRows(groups.map((g) => g.share), r1, R);
  const c = L.size / 2;
  const at = (r: number, a: number) => `${f2(c + r * Math.cos(a))} ${f2(c + r * Math.sin(a))}`;
  const wedge = (w: (typeof L.wedges)[number], g: number) =>
    `<g data-g="${g}" data-st="${lookOf(groups[g]!, -1)}">${w.rows
      .filter((row) => row.n > 0)
      .map(({ r, n }) => `<path pathLength="${n - 0.5}" d="M${at(r, w.from + (w.to - w.from) / (2 * n))}A${f2(r)} ${f2(r)} 0 0 1 ${at(r, w.to)}"/>`)
      .join("")}</g>`;
  const h = (2 * r1 - 28) / 2;
  const centre = centreAt(-1);
  return (
    `<div class="vf-ring hf-ring" style="width:${L.size}px;height:${L.size}px"><svg width="${L.size}" height="${L.size}" viewBox="0 0 ${L.size} ${L.size}" fill="none" stroke-linecap="round" stroke-width="${f2(2 * L.dotR)}" stroke-dasharray="0 1">${L.wedges.map(wedge).join("")}</svg>` +
    `<svg class="vf-rcn" width="${2 * h}" height="${2 * h}" viewBox="${-h} ${-h} ${2 * h} ${2 * h}"><text y="-1" text-anchor="middle" font-size="42" letter-spacing="-0.05em" font-weight="620" fill="var(--fx-ink)"><tspan class="hf-rv">${centre.pct}</tspan><tspan dx="1" font-size="20" font-weight="560" letter-spacing="-0.02em" fill="var(--fx-ink3)">%</tspan></text>` +
    `<text class="hf-rlb" y="31" text-anchor="middle" font-size="13" font-weight="400" fill="var(--fx-ink2)">${centre.label}</text></svg></div>`
  );
};
/* the rows: "Left" (earliest first) and "Stayed". The engine changes a row's look and words in place while the video plays. */
const row = (g: RingGroup) =>
  `<li class="${lookOf(g, -1)}"><span><i${g.share >= 10 ? "" : ' class="lt"'}></i></span><b>${esc(g.name)}</b><em>${wordOf(g, -1)}</em></li>`;
const rowsHtml = () => `<h4>Left</h4><ul>${LEFT.map(row).join("")}</ul><h4>${stayedWord(-1)}</h4><ul>${STAYED.map(row).join("")}</ul>`;
const audience = () =>
  `<div class="vf-au"><div class="vf-card vf-rc">${ringSvg(GROUPS, 56, 124)}</div><div class="vf-card vf-rows"><div class="hf-rows">${rowsHtml()}</div><p>One simulated viewer per group.</p></div></div>`;

/* ── Brain (brain-panel.tsx): the brain's card (the app's render: the rest still, and the one at 0:07 lighting up over it
   as that moment arrives), and the signals' card: the moment the rows are read at, four signals, each its curve against
   its resting level (dashed), ink up to the playhead, a coral line at the playhead while the video plays, a dot, and a
   word. ── */
/* a monotone cubic through the points (no overshoot between the seconds) */
function mono(xs: number[], ys: number[]) {
  const n = xs.length;
  const d: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!);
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
  let p = `M${f1(xs[0]!)} ${f1(ys[0]!)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1]! - xs[i]!) / 3;
    p += `C${f1(xs[i]! + h)} ${f1(ys[i]! + m[i]! * h)} ${f1(xs[i + 1]! - h)} ${f1(ys[i + 1]! - m[i + 1]! * h)} ${f1(xs[i + 1]!)} ${f1(ys[i + 1]!)}`;
  }
  return p;
}
const IX = Array.from({ length: CLIP + 1 }, (_, k) => k);
const sigSvg = (id: string, k: number, W: number) => {
  const [, , ry, v] = SIG[k]!;
  const x = (s: number) => (s / CLIP) * W;
  const d = mono(IX.map(x), v.map((u) => ry - u / 2));
  return (
    `<svg width="${W}" height="34" viewBox="0 0 ${W} 34"><defs><path id="${id}l" d="${d}"/><clipPath id="${id}c"><rect class="hf-sc" x="-3" y="-6" width="${W + 3}" height="46"/></clipPath></defs>` +
    `<path d="M0 ${ry}H${W}" stroke="var(--fx-ink3)" stroke-width="1.25" stroke-dasharray="2 4"/><use href="#${id}l" fill="none" stroke="var(--fx-ink3)" stroke-width="1.5" stroke-linecap="round"/>` +
    `<use href="#${id}l" fill="none" stroke="var(--fx-ink)" stroke-width="2.25" stroke-linecap="round" clip-path="url(#${id}c)"/><path class="hf-mk" d="M0 0V34" stroke="var(--fx-below)" stroke-width="2"/>` +
    `<circle class="hf-sd" cx="${W}" cy="${ry - v[CLIP]! / 2}" r="4" fill="var(--fx-ink)" stroke="var(--fx-card)" stroke-width="2"/></svg>`
  );
};
const brainPanel = (id: string) =>
  `<div class="hf-br"><div class="vf-card hf-bs"><img class="hf-bi" src="${PICS.brainRest}" ${WH.brain} alt="" loading="lazy" decoding="async"><img class="hf-bi hf-bl" src="${PICS.brainLit}" ${WH.brain} alt="" loading="lazy" decoding="async">` +
  `<span class="hf-bc"></span><span class="hf-lg"><span>calm</span><i></i><span>active</span></span></div>` +
  `<div class="vf-card hf-sg"><p>${momentLine(CLIP)}</p><div>${SIG.map(([n, m, , v], k) => `<div class="hf-sr"><span class="hf-sn"><b>${n}</b><span>${m}</span></span>${sigSvg(`${id}s${k}`, k, SIG_W)}<span class="hf-sw">${restWord(v[CLIP]!)}</span></div>`).join("")}</div></div></div>` +
  '<p class="hf-cap">A model of attention, not a scan.</p>';
/* the switch's panels, one shown at a time: k is the tab (0 Brain, 2 Audience) */
const panels = (id: string) =>
  `<div class="hf-pans"><div class="hf-pn" data-k="0">${brainPanel(id)}</div><div class="hf-pn on" data-k="2">${audience()}</div></div>`;

/* ── the screen ──
   Wide (result-page.tsx + WideFrame): the header row (Back, the title); the tile and the count at the left; at the right
   the sentence's card, the line's card, the switch and the panel.
   Phone (the shell's band + PhoneResult): Back, the title, New chat; the first card (the tile, the count, the line); the
   sentence 18 under it. The switch and the panels come under that on a real phone, below this stage. */
export const resultHtml = (d: boolean) =>
  d
    ? `<div class="hf-tb"><span class="hf-btn">${ic(I.back)}</span><b>${TITLE}</b></div><div class="vf vf-d"><div class="vf-left">${tile()}${under()}</div><div class="vf-right"><div class="vf-card vf-sc">${moment()}</div>` +
      `<div class="vf-card vf-lc">${lineFrame("hfd", PLOT.desk)}</div><div class="vf-rest">${tabs()}${panels("hfd")}</div></div></div>`
    : `<div class="hf-band"><span class="hf-btn">${ic(I.back)}</span><b>${TITLE}</b><span class="hf-btn">${ic(I.compose)}</span></div><div class="vf vf-p"><div class="vf-card vf-fc"><div class="vf-tb">${tile()}</div>${under()}<div class="vf-lb">${lineFrame("hfp", PLOT.phone)}</div></div>` +
      `<div class="vf-mt">${moment()}</div></div>`;
