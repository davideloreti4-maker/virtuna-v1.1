/**
 * The hero film's later screens as HTML strings: the wait and the result (with its Brain and Audience panels) and the
 * chat. A faithful port of the prototype's builders (landing-2026-11-24/v3/page.js, the fx block). Pure: strings in,
 * strings out; film-engine.ts writes them into the window and moves them. Sizes are the app's design px, from its
 * result components (first-block, curve, viewer-count, panel-switch, audience-panel, brain-panel, landing) and the
 * captures. The words inside are the app's own (what its screens say), not the page's.
 * Two layouts: `d` = the app's wide window (from 960 px), else its phone layout.
 */
import { MARK_PATH_NEXT } from "@/components/brand/maven-logo";

import { EXAMPLE_CLIP, EXAMPLE_CLIP_MOMENT, EXAMPLE_CLIP_POSTER, SAMPLE } from "../sample";
import { ASK, CC, CLIP, CURVE, NAMED, NAMED_END, NCOUNT, SCENES, shareWord, tcode, TYPED } from "./film-script";

/** Where the film's pictures are served (public/landing; change them here only). */
export const PICS = {
  clip: EXAMPLE_CLIP,
  poster: EXAMPLE_CLIP_POSTER,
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
let uid = 0;
/** a clip-path id that no other drawing on the page uses */
const nid = (p: string) => `${p}${++uid}`;

const TITLE = "My last video";
const HANDLE = SAMPLE.creator.handle;
/** "A third leave by 0:03." — the app's sentence for the named scene, from the curve (the band's Attila card says it too) */
export const SENTENCE = `${shareWord(1 - (CURVE[NAMED_END] ?? 0))} leave by ${tcode(NAMED_END)}.`;
/** What happens in the named scene, under the sentence (the cost table's moment, price/cost.tsx, says it too). */
export const SCENE_LINE = "She says hello and explains the week before any food shows on screen.";

/* ── the app's line icons, 24 x 24 ── */
const ic = (d: string, sw = 1.75) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  send: '<path d="M12 19V5.5M6 11l6-6 6 6"/>',
  chev: '<path d="m9.5 6 6 6-6 6"/>',
  back: '<path d="m14.5 6-6 6 6 6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  expand: '<path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5 13.5 10.5M4.5 19.5l6-6"/>',
  pulse: '<path d="M3.5 12h3.6l2.2-4.6 4.2 9.2 2.2-4.6h4.8"/>',
  compose: '<path d="M11 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V13"/><path d="M17.6 3.9a1.9 1.9 0 0 1 2.7 2.7l-7.8 7.8-3.4.8.8-3.4z"/>',
} as const;
const PLAY =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z"/></svg>';
/** Attila's mark (it takes the colour it is given) */
const MARK = `<svg class="mk" viewBox="8.43 19.5 83.14 72" aria-hidden="true"><path fill="currentColor" d="${MARK_PATH_NEXT}"/></svg>`;

/* ── the line (curve.tsx): rounded corners of 4, the named scene's coral, band, fill, ticks, the end dot, the playhead ── */
export const rpoly = (P: readonly (readonly [number, number])[], r = 4) => {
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
export const lineY = (pct: number, H: number) => 4 + (1 - pct / 100) * (H - 8);
const plotSvg = (W: number, H: number) => {
  const id = nid("vf");
  const x = (t: number) => (t / CLIP) * W;
  const line = rpoly(CURVE.map((v, t) => [x(t), lineY(v * 100, H)] as const));
  const base = H - 4;
  const [n0, n1] = SCENES[NAMED]!;
  const a = x(n0);
  const b = x(n1);
  const bw = Math.max(8, b - a);
  return (
    `<svg class="vf-curve" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><clipPath id="${id}"><rect x="${f1(a)}" y="-6" width="${f1(b - a)}" height="${H + 12}"/></clipPath></defs>` +
    `<path d="M0 ${base}H${W}" stroke="var(--fx-line)"/>` +
    `<rect class="vf-co" x="${f1(a - (bw - (b - a)) / 2)}" y="0" width="${f1(bw)}" height="${base}" rx="3" fill="var(--fx-below-soft)"/>` +
    `<path class="vf-fi" d="${line}L${f1(x(CLIP))} ${base}L0 ${base}Z" fill="var(--fx-sunk)"/>` +
    SCENES.slice(1)
      .map(([t0]) => `<path class="vf-fi" d="M${f1(x(t0))} ${base}v-5" stroke="var(--fx-ink3)" stroke-width="1"/>`)
      .join("") +
    `<path class="vf-ln" d="${line}" fill="none" stroke="var(--fx-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/>` +
    `<path class="vf-co" d="${line}" fill="none" stroke="var(--fx-below)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#${id})"/>` +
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
/* the wait's strip (running.tsx WaitStrip): seven equal tiles that fill as frames arrive */
const waitStrip = (W: number, H: number) =>
  `<div class="vf-sw" style="width:${W}px;height:${H}px">${SCENES.map((_, k) => `<div class="vf-st"><span class="vf-sh"></span><img src="${PICS.scene(k)}" ${WH.scene} alt=""></div>`).join("")}</div>`;
/* LineFrame (first-block.tsx): the plot with the playhead's chip over it, the strip 8 under it, the two times */
const lineFrame = (W: number, H: number, SH: number) =>
  `<div class="vf-lf" style="width:${W}px"><div class="vf-plot" style="height:${H}px">` +
  `<svg class="vf-wb" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><path d="M0 30H${W}" fill="none" stroke="var(--fx-ink)" stroke-opacity="0.16" stroke-width="2" stroke-dasharray="1 6" stroke-linecap="round"/></svg><span class="vf-scan"><i></i></span>` +
  plotSvg(W, H) +
  `<span class="hf-chip"></span></div><div class="vf-ss">${waitStrip(W, SH)}${stripHtml(W, SH)}</div><div class="vf-tm"><span>0:00</span><span>${tcode(CLIP)}</span></div></div>`;
/* the tile: the clip while it waits and while it plays; at rest its first frame and the play mark (no clip at all
   with reduced motion). backdrop-filter is written inline: the CSS pipeline here drops it from stylesheets. */
const tile = (still: boolean) =>
  `<div class="vf-tile">${still ? "" : `<video src="${PICS.clip}" poster="${PICS.poster}" muted loop playsinline preload="metadata"></video>`}<img class="vf-pic" src="${PICS.poster}" ${WH.poster} alt=""><span class="vf-shade"></span><span class="vf-pm" style="-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)">${PLAY}</span></div>`;
/* under the tile: the wait's words and clock, then in the same place the count (data-film-count: the browser checks read it) */
const under = () =>
  `<div class="vf-un"><p class="vf-bl"><span class="vf-bt">Building your 1,000 viewers<span class="vf-dots"><i></i><i></i><i></i></span></span><span class="vf-ck">0:00</span></p>` +
  `<p class="vf-ct"><span class="vf-n" data-film-count="">1,000</span><span class="vf-w">of 1,000 watched to the end</span></p></div>`;
const moment = () =>
  `<div class="vf-mo"><span class="vf-mf"><img src="${PICS.moment}" ${WH.moment} alt=""><span>${PLAY}</span></span><span><b>${SENTENCE}</b><span>${SCENE_LINE}</span></span></div>`;
const tabs = () => '<div class="vf-tabs"><span>Brain</span><span>Engagement</span><span class="on">Audience</span></div>';

/* ── Audience (audience-panel.tsx). The ten groups in the app's order (not the page's), with the shares and leave times of
   the example account: four groups gone by 0:03 (the named scene, coral), Sharers by 0:07, Niche experts by 0:17, the rest stay
   to the end (460 of 1,000). A group is gone once the playhead passes its time (group-state.ts). ── */
const RING_ORDER = ["Commenters", "Savers", "Silent viewers", "Sharers", "Fast scrollers", "Searchers", "Shoppers", "Niche experts", "Loyal followers", "From other niches"];
export type RingGroup = { name: string; share: number; left: number | null };
const rank = (n: string) => {
  const i = RING_ORDER.indexOf(n);
  return i < 0 ? RING_ORDER.length : i;
};
export const GROUPS: readonly RingGroup[] = [...SAMPLE.groups]
  .sort((a, b) => rank(a.name) - rank(b.name))
  .map((g) => ({ name: g.name, share: g.share, left: g.goneBy }));

/* ring-layout.ts ringDots: 1,000 dots in one wedge per group, as wide as its weight, on rows between r1 and R at one pitch */
const ringDots = (ws: readonly number[], r1: number, R: number, n = 1000, gapDeg = 2.6, pad = 10) => {
  const size = Math.ceil(2 * R + pad);
  const c = size / 2;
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
    const cells: { a: number; r: number; j: number; c: number }[] = [];
    rows.forEach((r, j2) => {
      for (let k = 0; k < ns[j2]!; k++) {
        const u = (k + 0.5) / ns[j2]!;
        cells.push({ a: a0 + u * t, r, j: j2, c: Math.abs(u - 0.5) });
      }
    });
    cells.sort((A, B) => A.j - B.j || A.c - B.c);
    a0 += t + gap;
    return cells.map((q) => [c + q.r * Math.cos(q.a), c + q.r * Math.sin(q.a)] as const);
  });
  return { size, dotR: Math.round(pitch * 0.31 * 100) / 100, wedges };
};
const circles = (dots: readonly (readonly [number, number])[], r: number) => {
  const d = r.toFixed(2);
  const w = (2 * r).toFixed(2);
  return dots.map(([x, y]) => `M${(x - r).toFixed(2)} ${y.toFixed(1)}a${d} ${d} 0 1 0 ${w} 0a${d} ${d} 0 1 0 -${w} 0`).join("");
};
/* audience-ring.tsx: one path per wedge (its look is set by the engine) and the centre (RingCentre) */
const ringSvg = (r1: number, R: number) => {
  const L = ringDots(GROUPS.map((g) => g.share), r1, R);
  const h = (2 * r1 - 28) / 2;
  return (
    `<div class="vf-ring hf-ring" style="width:${L.size}px;height:${L.size}px"><svg width="${L.size}" height="${L.size}" viewBox="0 0 ${L.size} ${L.size}">${L.wedges.map((dots, g) => `<path data-g="${g}" d="${circles(dots, L.dotR)}"/>`).join("")}</svg>` +
    `<svg class="vf-rcn" width="${2 * h}" height="${2 * h}" viewBox="${-h} ${-h} ${2 * h} ${2 * h}"><text y="-1" text-anchor="middle" font-size="42" letter-spacing="-0.05em" font-weight="620" fill="var(--fx-ink)"><tspan class="hf-rv">${Math.round(NCOUNT / 10)}</tspan><tspan dx="1" font-size="20" font-weight="560" letter-spacing="-0.02em" fill="var(--fx-ink3)">%</tspan></text>` +
    `<text class="hf-rlb" y="31" text-anchor="middle" font-size="13" font-weight="400" fill="var(--fx-ink2)">stayed</text></svg></div>`
  );
};
/** A group is gone at `vt` seconds into the video (-1: at rest, the video's end). */
export const gone = (g: RingGroup, vt: number) => g.left != null && (vt < 0 || vt >= g.left);
/* the rows: "Left" (earliest first) and "Stayed", or "Watching" while the video plays (vt: seconds into it, -1 at rest) */
export const rowsHtml = (vt: number) => {
  const row = (g: RingGroup) => {
    const out = gone(g, vt);
    const k = out ? (g.left === NAMED_END ? "c" : "l") : "w";
    return `<li class="${k}"><span><i class="${g.share >= 10 ? "" : "lt"}"></i></span><b>${esc(g.name)}</b><em>${out ? "Left by " + tcode(g.left!) : vt >= 0 ? "Watching" : "To the end"}</em></li>`;
  };
  const left = GROUPS.filter((g) => g.left != null).sort((a, b) => a.left! - b.left!);
  const stayed = GROUPS.filter((g) => g.left == null);
  return `<h4>Left</h4><ul>${left.map(row).join("")}</ul><h4>${vt >= 0 ? "Watching" : "Stayed"}</h4><ul>${stayed.map(row).join("")}</ul>`;
};
/* wide: the ring's card and the rows' card side by side, 1 : 1.15; phone: stacked, the ring in a 350 card, the caption under both */
const audience = (d: boolean) =>
  d
    ? `<div class="vf-au"><div class="vf-card vf-rc">${ringSvg(56, 124)}</div><div class="vf-card vf-rows"><div class="hf-rows">${rowsHtml(-1)}</div><p>One simulated viewer per group.</p></div></div>`
    : `<div class="hf-aup"><div class="vf-card vf-rc hf-rcp">${ringSvg(74, 158)}</div><div class="vf-card hf-rwp"><div class="hf-rows">${rowsHtml(-1)}</div></div><p class="hf-cap">One simulated viewer per group.</p></div>`;

/* ── Brain (brain-panel.tsx): the brain's card (the app's render: the rest still, and the one at 0:07 lighting up over it
   as that moment arrives), and the signals' card: the moment the rows are read at, four signals, each its curve against
   its resting level (dashed), ink up to the playhead, a coral line at the playhead while the video plays, a dot, and a
   word. The curves are traced from the app's capture: per second, 2x px above the resting line, which sits RY css px
   down the 34-tall row. ── */
const run = (a: number[]) => [...a, ...Array<number>(CLIP + 1 - a.length).fill(a[a.length - 1]!)];
export const SIG: readonly (readonly [string, string, number, number[]])[] = [
  ["Eyes", "what there is to look at", 28.5, run([0, 0, 2, 10, 20, 30, 38, 42, 45, 46, 45, 43, 40, 38, 37, 36])],
  ["Focus", "how closely they follow", 29, run([0, 0, 1, 8, 20, 32, 40, 43, 40, 32, 25, 20, 17, 15, 15, 14])],
  ["Feeling", "how much it moves them", 28, run([0, 0, 0, 2, 6, 11, 16, 20, 23, 24, 23, 20, 17, 15, 14, 13])],
  ["Wandering", "how far the mind drifts", 15.5, run([0, 0, -1, -4, -8, -12, -13, -11, -7, -3, 1, 3, 5, 6, 7])],
];
export const level = (k: number, t: number) => {
  const v = SIG[k]![3];
  const i = Math.min(CLIP - 1, Math.floor(t));
  return v[i]! + (v[i + 1]! - v[i]!) * (t - i);
};
export const restWord = (lv: number) => (lv > 3 ? "above rest" : lv < -3 ? "below rest" : "at rest");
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
  let p = `M${xs[0]} ${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1]! - xs[i]!) / 3;
    p += `C${xs[i]! + h} ${ys[i]! + m[i]! * h} ${xs[i + 1]! - h} ${ys[i + 1]! - m[i + 1]! * h} ${xs[i + 1]} ${ys[i + 1]}`;
  }
  return p;
}
const IX = Array.from({ length: CLIP + 1 }, (_, k) => k);
const sigSvg = (k: number, W: number) => {
  const [, , ry, v] = SIG[k]!;
  const x = (s: number) => (s / CLIP) * W;
  const id = nid("hfs");
  const d = mono(IX.map(x), v.map((u) => ry - u / 2));
  return (
    `<svg width="${W}" height="34" viewBox="0 0 ${W} 34"><defs><clipPath id="${id}"><rect class="hf-sc" x="-3" y="-6" width="${W + 3}" height="46"/></clipPath></defs>` +
    `<path d="M0 ${ry}H${W}" stroke="var(--fx-ink3)" stroke-width="1.25" stroke-dasharray="2 4"/><path d="${d}" fill="none" stroke="var(--fx-ink3)" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="var(--fx-ink)" stroke-width="2.25" stroke-linecap="round" clip-path="url(#${id})"/><path class="hf-mk" d="M0 0V34" stroke="var(--fx-below)" stroke-width="2"/>` +
    `<circle class="hf-sd" cx="${W}" cy="${ry - v[CLIP]! / 2}" r="4" fill="var(--fx-ink)" stroke="var(--fx-card)" stroke-width="2"/></svg>`
  );
};
const brainPanel = (d: boolean) => {
  const lw = d ? 96 : 112;
  const W = (d ? 277 : 325) - lw - 74 - 20;
  return (
    `<div class="hf-br"><div class="vf-card hf-bs"><img class="hf-bi" src="${PICS.brainRest}" ${WH.brain} alt=""><img class="hf-bi hf-bl" src="${PICS.brainLit}" ${WH.brain} alt="">` +
    `<span class="hf-bc"></span><span class="hf-lg"><span>calm</span><i></i><span>active</span></span></div>` +
    `<div class="vf-card hf-sg"><p>At ${tcode(CLIP)} · the dashed line is at rest</p><div>${SIG.map(([n, m, , v], k) => `<div class="hf-sr"><span class="hf-sn" style="width:${lw}px"><b>${n}</b><span>${m}</span></span>${sigSvg(k, W)}<span class="hf-sw">${restWord(v[CLIP]!)}</span></div>`).join("")}</div></div></div>` +
    '<p class="hf-cap">A model of attention, not a scan.</p>'
  );
};
/* the switch's panels, one shown at a time: k is the tab (0 Brain, 2 Audience) */
const panels = (d: boolean) =>
  `<div class="hf-pans"><div class="hf-pn" data-k="0">${brainPanel(d)}</div><div class="hf-pn on" data-k="2">${audience(d)}</div></div>`;

/* ── the chat (the thread of "my last video"): the first ask and its result card, then "Fix the first 3 seconds" and the
   answer, three openings with a score each (hooks: "Would stop to watch", rings that fill when scored). ── */
const who = () => `<div class="hf-who">${MARK}<b>Attila</b></div>`;
const gauge = (D: number, sw: number) => {
  const r = D / 2 - sw / 2 - 1;
  const C = 2 * Math.PI * r;
  const A = (C * 300) / 360;
  const c = D / 2;
  return (
    `<div class="hf-gau" style="width:${D}px;height:${D}px"><svg width="${D}" height="${D}" viewBox="0 0 ${D} ${D}"><g transform="rotate(120 ${c} ${c})" fill="none" stroke-width="${sw}" stroke-linecap="round">` +
    `<circle cx="${c}" cy="${c}" r="${f1(r)}" stroke="var(--fx-dot)" stroke-dasharray="${A.toFixed(2)} ${C.toFixed(2)}"/><circle cx="${c}" cy="${c}" r="${f1(r)}" stroke="var(--fx-ink)" stroke-dasharray="${((A * NCOUNT) / 1000).toFixed(2)} ${C.toFixed(2)}"/></g></svg>` +
    `<p><b>${Math.round(NCOUNT / 10)}<small>%</small></b><span>watch to<br>the end</span></p></div>`
  );
};
const chatLine = (W: number, H: number) => {
  const x = (t: number) => (t / CLIP) * W;
  const y = (v: number) => 3 + (1 - v) * (H - 6);
  const line = rpoly(CURVE.map((v, t) => [x(t), y(v)] as const));
  const id = nid("hfc");
  const a = x(SCENES[NAMED]![0]);
  const b = x(SCENES[NAMED]![1]);
  const bw = Math.max(8, b - a);
  return (
    `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><clipPath id="${id}"><rect x="${f1(a)}" y="-6" width="${f1(b - a)}" height="${H + 12}"/></clipPath></defs>` +
    `<rect x="${f1(a - (bw - (b - a)) / 2)}" y="0" width="${f1(bw)}" height="${H}" rx="3" fill="var(--fx-below-soft)"/><path d="${line}L${W} ${H}L0 ${H}Z" fill="var(--fx-sunk)"/>` +
    SCENES.slice(1)
      .map(([t0]) => `<path d="M${f1(x(t0))} ${H}v-5" stroke="var(--fx-ink3)" stroke-width="1"/>`)
      .join("") +
    `<path d="${line}" fill="none" stroke="var(--fx-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="${line}" fill="none" stroke="var(--fx-below)" stroke-width="2.5" stroke-linecap="round" clip-path="url(#${id})"/></svg>`
  );
};
const resultCard = (d: boolean) => {
  const W = d ? 688 : 329;
  return (
    `<div class="hf-rc"><div class="hf-rct"><span class="hf-rcv"><img src="${PICS.poster}" ${WH.poster} alt=""></span>${gauge(d ? 140 : 120, d ? 14 : 12)}</div>` +
    `<div class="hf-rcl">${chatLine(W, d ? 76 : 64)}<p><span>0:00</span><span>${tcode(CLIP)}</span></p></div><p class="hf-rcs">${SENTENCE}</p>` +
    `<div class="hf-open">${ic(I.expand, 2)}<b>Open simulation</b>${ic(I.arrow, 2)}</div></div>`
  );
};
/** the 44 px score ring's circumference and its 300° arc */
export const RING44 = (() => {
  const C = 2 * Math.PI * 18;
  return { C, A: (C * 300) / 360 };
})();
const ring44 = () =>
  `<svg viewBox="0 0 44 44"><g transform="rotate(120 22 22)" fill="none" stroke-width="4" stroke-linecap="round"><circle cx="22" cy="22" r="18" stroke="var(--fx-dot)" stroke-dasharray="${RING44.A.toFixed(2)} ${RING44.C.toFixed(2)}"/><circle class="hf-ga" cx="22" cy="22" r="18" stroke="var(--fx-ink)" stroke-dasharray="0 ${RING44.C.toFixed(2)}"/></g></svg>`;
const hooks = () =>
  `<div class="hf-hk"><div class="hf-hkt"><span>Would stop to watch</span><span>of every 100 viewers</span></div>` +
  SAMPLE.hooks
    .slice(0, 3)
    .map((h) => `<div class="hf-hr"><div class="hf-g" data-s="${h.score}">${ring44()}<i>${ic(I.pulse, 2)}</i><b>${h.score}</b></div><p>${esc(h.text)}</p></div>`)
    .join("") +
  "</div>";
/* the thread, top to bottom: [html, margin above, shown from (s into the chat; -1: already there), until] */
const THREAD = (d: boolean): [string, number, number, number][] => [
  [`<div class="hf-u"><span>${esc(TYPED)}</span></div>`, 0, -1, 99],
  [who(), 18, -1, 99],
  [resultCard(d), 8, -1, 99],
  [`<div class="hf-u"><span>${esc(ASK)}</span></div>`, 22, CC.sent, 99],
  [who(), 18, CC.think, 99],
  [`<div class="hf-think"><span class="vf-dots"><i></i><i></i><i></i></span>Writing hooks</div>`, 6, CC.think, CC.card],
  [hooks(), 8, CC.card, 99],
];
/** each message's [shown from, until] in seconds into the chat, and the moments the thread changes */
export const VIS: readonly (readonly [number, number])[] = THREAD(false).map(([, , a, b]) => [a, b] as const);
export const EV: readonly number[] = [...new Set(VIS.flat().filter((x) => x > 0 && x < 99))].sort((a, b) => a - b);
const composer = (ph: string, words: string) =>
  `<div class="hf-cmp"><div class="hf-ctx"><span class="hf-cph">${ph}</span><span class="hf-cty">${esc(words)}</span><span class="hf-ccv"></span></div>` +
  `<div class="fx-row"><span class="fx-plus">${ic(I.plus, 2)}</span><span class="fx-aud">Audience: ${esc(HANDLE)}${ic(I.chev, 2.2)}</span><span class="fx-send">${ic(I.send, 2.3)}<span>${ic(I.send, 2.3)}</span></span></div></div>`;

/* ── the screens ──
   phone (video-result.tsx PhoneResult): the first card; the moment 18 under it; the switch 20 under that; the panel 10
   under that. Wide (WideFrame): the header row; the tile and the count at the left; the sentence's card, the line's card,
   the switch and the panel at the right. */
export const resultHtml = (d: boolean, still: boolean) =>
  `<div class="fx-scene fx-b" data-st="pre">` +
  (d
    ? `<div class="hf-tb"><span class="hf-btn">${ic(I.back, 2)}</span><b>Video · ${tcode(CLIP)}</b></div><div class="fx-fit vf vf-d"><div class="vf-left">${tile(still)}${under()}</div><div class="vf-right"><div class="vf-card vf-sc"><div class="vf-r">${moment()}</div></div>` +
      `<div class="vf-card vf-lc">${lineFrame(540, 104, 46)}</div><div class="vf-r vf-rest">${tabs()}${panels(d)}</div></div></div>`
    : `<div class="fx-fit vf"><div class="vf-card vf-fc"><div class="vf-tb">${tile(still)}</div>${under()}<div class="vf-lb">${lineFrame(333, 100, 38)}</div></div>` +
      `<div class="vf-r vf-mt">${moment()}</div><div class="vf-r vf-tt">${tabs()}</div><div class="vf-r hf-pp">${panels(d)}</div></div>`) +
  "</div>";
export const chatHtml = (d: boolean) =>
  `<div class="fx-scene hf-c" data-st="pre"><div class="hf-chh">` +
  (d
    ? `<b>${TITLE}</b>`
    : `<span class="hf-btn">${ic(I.back, 2)}</span><div><b>${TITLE}</b><span>For ${esc(HANDLE)}</span></div><span class="hf-btn">${ic(I.compose, 1.9)}</span>`) +
  `</div><div class="hf-tv"><div class="hf-th">${THREAD(d)
    .map(([h, m]) => `<div class="hf-it" style="margin-top:${m}px">${h}</div>`)
    .join("")}</div></div>${composer("Message Attila", ASK)}</div>`;
