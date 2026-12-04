/**
 * The three app pieces under the plan cards (pieces.tsx), as data and as a player: a port of the prototype's price
 * pieces (landing-2026-11-24/d10/bottom/page.js 153–214: `gaugeR`, `ringsR`, `pvR`). The result's ring fills to the
 * share who watch to the end as its number rolls up; the three openings are scored in turn; the proven videos come in
 * one by one. Wide, the pieces play as one when the card scrolls in; on a phone each piece plays as it comes into view.
 *
 * pieces.tsx draws the final frame with the geometry below; `createPieces` (the scroll player) moves it. Made, it shows
 * the start; `destroy()` puts the server's markup back. The parts are found by their plain class names (`ap-*`).
 */
import { NCOUNT } from "../hero/film-script";
import { RING44 } from "../hero/film-markup";
import { keep } from "../platform/panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../platform/use-panel-engine";
import { SAMPLE } from "../sample";
import { c01, createScrollPlayer, fade, IN, LINE, OUT, paint, RING, roll, SETTLE, STEP } from "./scroll-player";

/** The openings scored (the chat's first three) and the proven videos shown (the three the chat shows, with handles). */
export const HOOKS = SAMPLE.hooks.slice(0, 3);
export const PROVEN = SAMPLE.proven.slice(0, 3);
/** Of every 100 viewers, how many watch to the end: the curve's end (46). */
export const END_PCT = Math.round(NCOUNT / 10);

/** The result's gauge (film-markup `gauge`, 132 px, a 12 px stroke): 300° of track, the arc to the end's share. */
const G_SIZE = 132;
const G_STROKE = 12;
const G_R = G_SIZE / 2 - G_STROKE / 2 - 1;
const G_C = 2 * Math.PI * G_R;
const G_A = (G_C * 300) / 360;
export const GAUGE = { size: G_SIZE, stroke: G_STROKE, r: G_R, track: `${G_A.toFixed(2)} ${G_C.toFixed(2)}` } as const;
/** The gauge's arc, `g` (0..1) of the way to the end's share. */
export const gaugeDash = (g: number) => `${(G_A * (NCOUNT / 1000) * g).toFixed(2)} ${G_C.toFixed(2)}`;

/** A score's ring (film-markup ring44, drawn at 40 px): its 300° track, and its arc `q` (0..1) of the way to `score`. */
export const RING_TRACK = `${RING44.A.toFixed(2)} ${RING44.C.toFixed(2)}`;
export const ringDash = (score: number, q: number) => `${(((RING44.A * score) / 100) * q).toFixed(2)} ${RING44.C.toFixed(2)}`;

/** The proven videos come in this far apart, in seconds. */
const PV_STEP = 0.12;
/** When each part starts, seconds after its track does: wide (one track) and on a phone (one track per piece). */
const AT = { wide: { gauge: 0.3, rings: 0.75, videos: 0.5 }, phone: { gauge: 0.15, rings: 0.25, videos: 0.15 } } as const;
/** Pieces play as one from this width (price.module.css lays them in a row there). */
const WIDE = "(min-width: 1024px)";

export function createPieces(root: HTMLElement): PanelEngine {
  const pcs = [...root.querySelectorAll<HTMLElement>(".ap-pc")];
  const gArc = root.querySelector<SVGElement>(".ap-gar");
  const gNum = root.querySelector<HTMLElement>(".ap-gn");
  const rings = [...root.querySelectorAll<HTMLElement>(".ap-ring")].flatMap((r, k) => {
    const arc = r.querySelector<SVGElement>(".ap-rar");
    const icon = r.querySelector<HTMLElement>("i");
    const num = r.querySelector<HTMLElement>("b");
    const score = HOOKS[k]?.score;
    return arc && icon && num && score !== undefined ? [{ arc, icon, num, score }] : [];
  });
  const videos = [...root.querySelectorAll<HTMLElement>(".ap-pvc")];
  if (pcs.length !== 3 || !gArc || !gNum || rings.length !== HOOKS.length || videos.length !== PROVEN.length) {
    return NOOP_ENGINE;
  }
  const restore = keep([gArc, ...rings.flatMap((r) => [r.arc, r.icon, r.num]), ...videos], ["style", "stroke-dasharray"], [gNum]);

  /* the result lands: the ring fills to the end's share as the number rolls up (the app's count, 1.5 s) */
  const gauge = (t: number, at: number) => {
    const g = roll((t - at) / LINE);
    gArc.setAttribute("stroke-dasharray", gaugeDash(g));
    paint(gArc, g > 0.001 ? 1 : 0); /* hidden at 0, where its round cap would show as a dot */
    const n = String(Math.round(END_PCT * g));
    if (gNum.textContent !== n) gNum.textContent = n;
  };
  const gaugeEnd = (at: number) => at + LINE;
  /* the openings are scored in turn (the film's CC.scoreK): each ring fills (0.9 s) as its pulse gives way to its score */
  const scores = (t: number, at: number) =>
    rings.forEach((r, k) => {
      const a0 = at + k * STEP;
      const q = SETTLE(c01((t - a0) / RING));
      r.arc.setAttribute("stroke-dasharray", ringDash(r.score, q));
      paint(r.arc, q > 0.001 ? 1 : 0);
      const on = fade(t, a0, OUT);
      paint(r.icon, 1 - on, 0, 0);
      paint(r.num, on);
    });
  const scoresEnd = (at: number) => at + (rings.length - 1) * STEP + RING;
  /* the proven videos arrive one by one, rising 10 px */
  const proven = (t: number, at: number) =>
    videos.forEach((el, k) => {
      const q = fade(t, at + k * PV_STEP);
      paint(el, q, (1 - q) * 10);
    });
  const provenEnd = (at: number) => at + (videos.length - 1) * PV_STEP + IN;

  const player = createScrollPlayer();
  const wide = typeof window.matchMedia === "function" && window.matchMedia(WIDE).matches;
  if (wide) {
    const at = AT.wide;
    player.add({
      name: "pieces",
      el: root,
      dur: Math.max(gaugeEnd(at.gauge), scoresEnd(at.rings), provenEnd(at.videos)),
      render: (t) => {
        gauge(t, at.gauge);
        scores(t, at.rings);
        proven(t, at.videos);
      },
    });
  } else {
    const at = AT.phone;
    const [a, b, c] = pcs as [HTMLElement, HTMLElement, HTMLElement];
    player.add({ name: "pieces-result", el: a, dur: gaugeEnd(at.gauge), render: (t) => gauge(t, at.gauge) });
    player.add({ name: "pieces-hooks", el: b, dur: scoresEnd(at.rings), render: (t) => scores(t, at.rings) });
    player.add({ name: "pieces-proven", el: c, dur: provenEnd(at.videos), render: (t) => proven(t, at.videos) });
  }

  let destroyed = false;
  return {
    play: () => player.play(),
    pause: () => player.pause(),
    finalFrame: () => player.finalFrame(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      player.destroy();
      restore();
    },
  };
}
