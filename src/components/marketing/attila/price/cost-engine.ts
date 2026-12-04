/**
 * The Attila pieces beside what creators pay today (cost.tsx), as data and as a player: a port of the prototype's cost
 * table (landing-2026-11-24/d10/bottom/page.js 216–358: `batches`, `buildMoment`, `sgR`, `scR`, `auR`, `moR`). The
 * strategist's answer streams in a word at a time; the script's lines come in one by one; the group's viewers light up
 * among the 1,000 in nine handfuls, then what they say; the moment's line draws, its drop turns coral and the sentence
 * lands. Wide, the column plays as one when it scrolls in, row after row; on a phone each piece plays as it comes into
 * view.
 *
 * cost.tsx draws the final frame with the data below; `createCost` (the scroll player) moves it. Made, it shows the
 * start and draws the moment's line at its box's own width (again when the window is resized); `destroy()` puts the
 * server's markup back. The parts are found by their plain class names (`cs-*`).
 */
import { CLIP, CURVE, NAMED, SCENES } from "../hero/film-script";
import { rpoly } from "../hero/film-markup";
import { keep, tc } from "../platform/panel-kit";
import { sheetOf, START } from "../platform/panels/audience-engine";
import { NOOP_ENGINE, type PanelEngine } from "../platform/use-panel-engine";
import { SAMPLE } from "../sample";
import { c01, createScrollPlayer, DRAW, fade, IN, LINE, OUT, paint } from "./scroll-player";

/** The group's sheet: the audience panel's open group (the first, by share, of the groups gone by 0:03). */
export const SHEET = sheetOf(START);

/** The group's viewers among the 1,000 light up in this many handfuls (every ninth dot in each). */
const HANDFULS = 9;
/** The sheet's dots of the group, one path per handful: its dot path (`M x y h0` a dot) dealt out in turn. */
export const HANDFUL_PATHS: readonly string[] = (() => {
  const dots = SHEET.ink.match(/M[^M]+/g) ?? [];
  return Array.from({ length: HANDFULS }, (_, b) => dots.filter((_, k) => k % HANDFULS === b).join(""));
})();

/** The script's first three lines, as the remix panel times them: the opening at 0:00, then 0:03 and 0:15. */
export const SCRIPT_LINES: readonly { at: string; line: string }[] = [
  { at: tc(0), line: SAMPLE.hooks[0]?.text ?? "" },
  ...SAMPLE.remix.script.slice(0, 2),
];

/** The moment's line box as the server draws it (price.module.css: 40 px high; 448 px wide in the 600 px column from
    1024 px). The player redraws it at the box's own size. */
export const MOMENT_BOX = { W: 448, H: 40 } as const;

const f1 = (n: number) => n.toFixed(1);

/** The moment's line in a W x H box (the prototype's `buildMoment`): the share still watching over the clip with the
    app's rounded corners, the named scene's band and its stretch of the line in coral, the fill, a tick at each later
    scene, the end dot. Strings, so the server and the player write exactly the same. */
export function momentAt(W: number, H: number) {
  const x = (t: number) => (t / CLIP) * W;
  const y = (v: number) => 3 + (1 - v) * (H - 6);
  const line = rpoly(CURVE.map((v, t) => [x(t), y(v)] as const));
  const [n0, n1] = SCENES[NAMED]!;
  const a = x(n0);
  const b = x(n1);
  return {
    width: String(W),
    height: String(H),
    viewBox: `0 0 ${W} ${H}`,
    line,
    area: `${line}L${W} ${H}L0 ${H}Z`,
    clip: { x: f1(a), width: f1(b - a), height: String(H + 12) },
    band: { x: f1(a - 2), width: f1(b - a + 4), height: String(H) },
    ticks: SCENES.slice(1).map(([t0]) => `M${f1(x(t0))} ${H}v-5`),
    dot: { cx: f1(W), cy: f1(y(CURVE[CLIP] ?? 0)) },
  };
}

/** The answer's words stream in this far apart, with a breath between its two lines (s). */
const WORD = 0.034;
const BREATH = 0.22;
/** The script's lines come in this far apart; the handfuls of viewers light up this far apart (s). */
const LINE_STEP = 0.2;
const HANDFUL_STEP = 0.07;
/** After the first handful: the quote, then the sheet's rows (s). */
const QUOTE_AT = 0.75;
const ROWS_AT = 0.9;
/** The moment, from its start: [when, for how long] the drop turns coral, the fill and ticks come in, the end dot
    lands, the sentence lands (s); the line draws over LINE from the start. */
const MO = { coral: [0.5, 0.4], fill: [0.9, 0.8], dot: [1.2, 0.3], words: [0.9, 0.5] } as const;
/** Wide, the rows start ROW s apart, one track for the column; on a phone each piece is its own track. */
const ROW = 0.32;
const AT = {
  wide: { sg: 0.25, sc: ROW + 0.15, au: 2 * ROW + 0.1, mo: 3 * ROW },
  phone: { sg: 0.2, sc: 0.15, au: 0.1, mo: 0.1 },
} as const;
/** The column plays as one from this width (price.module.css lays the pieces beside the costs there). */
const WIDE = "(min-width: 1024px)";

/** The line drawn `off` (0..1) short of its end; drawn in full, nothing is written on it (the server's markup). */
function dash(el: SVGElement, off: number) {
  el.style.strokeDashoffset = off < 0.0001 ? "" : off.toFixed(4);
  if (el.getAttribute("style") === "") el.removeAttribute("style");
}

export function createCost(root: HTMLElement): PanelEngine {
  const all = <T extends Element>(s: string) => [...root.querySelectorAll<T>(s)];
  const one = <T extends Element>(s: string) => root.querySelector<T>(s);
  const answer = all<HTMLElement>(".cs-sg-p").map((p) => [...p.children] as HTMLElement[]);
  const lines = all<HTMLElement>(".cs-sl");
  const handfuls = all<SVGElement>(".cs-dots .ink");
  const quote = one<HTMLElement>(".cs-au blockquote");
  const rows = one<HTMLElement>(".cs-au dl");
  const box = one<HTMLElement>(".cs-moc");
  const svg = box?.querySelector<SVGSVGElement>("svg");
  const clipRect = one<SVGElement>(".cs-mcr");
  const band = one<SVGElement>(".cs-mband");
  const area = one<SVGElement>(".cs-marea");
  const ticks = all<SVGElement>(".cs-mtick");
  const ln = one<SVGElement>(".cs-mln");
  const lnCoral = one<SVGElement>(".cs-mcol");
  const coral = all<SVGElement>(".cs-mco");
  const fill = all<SVGElement>(".cs-mfill");
  const dot = one<SVGElement>(".cs-mdt");
  const sentence = one<HTMLElement>(".cs-mos");
  const scene = one<HTMLElement>(".cs-mol");
  const pieces = all<HTMLElement>(".cs-row:not(.cs-tot) .cs-att");
  const [w1, w2] = answer;
  if (
    !w1?.length || !w2?.length || !lines.length || handfuls.length !== HANDFULS || !quote || !rows || !box || !svg ||
    !clipRect || !band || !area || ticks.length !== SCENES.length - 1 || !ln || !lnCoral || !dot || !sentence ||
    !scene || pieces.length !== 4
  ) {
    return NOOP_ENGINE;
  }
  const moving = [...w1, ...w2, ...lines, ...handfuls, quote, rows, ln, ...coral, ...fill, dot, sentence, scene];
  const drawing = [svg, clipRect, band, area, ...ticks, ln, lnCoral, dot];
  const restoreStyle = keep(moving, ["style"]);
  const restoreDrawing = keep(drawing, ["width", "height", "viewBox", "x", "d", "cx", "cy"]);

  /* the moment's line at its box's own size (the server drew it at MOMENT_BOX) */
  const fit = () => {
    const W = Math.round(box.clientWidth);
    const H = Math.round(box.clientHeight);
    if (W < 60 || !H) return;
    const g = momentAt(W, H);
    if (svg.getAttribute("viewBox") === g.viewBox) return;
    svg.setAttribute("width", g.width);
    svg.setAttribute("height", g.height);
    svg.setAttribute("viewBox", g.viewBox);
    clipRect.setAttribute("x", g.clip.x);
    clipRect.setAttribute("width", g.clip.width);
    clipRect.setAttribute("height", g.clip.height);
    band.setAttribute("x", g.band.x);
    band.setAttribute("width", g.band.width);
    band.setAttribute("height", g.band.height);
    area.setAttribute("d", g.area);
    ticks.forEach((tk, k) => tk.setAttribute("d", g.ticks[k]!));
    ln.setAttribute("d", g.line);
    lnCoral.setAttribute("d", g.line);
    dot.setAttribute("cx", g.dot.cx);
    dot.setAttribute("cy", g.dot.cy);
  };
  fit();
  let fitRaf = 0;
  const onResize = () => {
    if (!fitRaf)
      fitRaf = requestAnimationFrame(() => {
        fitRaf = 0;
        fit();
      });
  };
  window.addEventListener("resize", onResize);

  /* the strategist: the answer streams in a word at a time, then the fix */
  const second = (at: number) => at + w1.length * WORD + BREATH;
  const sg = (t: number, at: number) => {
    w1.forEach((w, i) => paint(w, fade(t, at + i * WORD, OUT)));
    const t2 = second(at);
    w2.forEach((w, i) => paint(w, fade(t, t2 + i * WORD, OUT)));
  };
  const sgEnd = (at: number) => second(at) + (w2.length - 1) * WORD + OUT;
  /* the script: its lines come in one by one, rising 8 px */
  const sc = (t: number, at: number) =>
    lines.forEach((el, k) => {
      const q = fade(t, at + k * LINE_STEP);
      paint(el, q, (1 - q) * 8);
    });
  const scEnd = (at: number) => at + (lines.length - 1) * LINE_STEP + IN;
  /* the audience: the group's viewers light up among the 1,000, then what they say */
  const au = (t: number, at: number) => {
    handfuls.forEach((h, k) => paint(h, fade(t, at + k * HANDFUL_STEP, OUT)));
    const q1 = fade(t, at + QUOTE_AT);
    paint(quote, q1, (1 - q1) * 6);
    const q2 = fade(t, at + ROWS_AT);
    paint(rows, q2, (1 - q2) * 6);
  };
  const auEnd = (at: number) => Math.max(at + (HANDFULS - 1) * HANDFUL_STEP + OUT, at + QUOTE_AT + IN, at + ROWS_AT + IN);
  /* the moment: the line draws, the drop turns coral, the sentence lands */
  const part = (t: number, at: number, [from, d]: readonly [number, number]) => fade(t, at + from, d);
  const mo = (t: number, at: number) => {
    dash(ln, 1 - DRAW(c01((t - at) / LINE)));
    const co = part(t, at, MO.coral);
    coral.forEach((e) => paint(e, co));
    const fi = part(t, at, MO.fill);
    fill.forEach((e) => paint(e, fi));
    paint(dot, part(t, at, MO.dot));
    const q = part(t, at, MO.words);
    paint(sentence, q, (1 - q) * 6);
    paint(scene, q, (1 - q) * 6);
  };
  const moEnd = (at: number) => at + Math.max(LINE, ...Object.values(MO).map(([from, d]) => from + d));

  const player = createScrollPlayer();
  const wide = typeof window.matchMedia === "function" && window.matchMedia(WIDE).matches;
  if (wide) {
    const at = AT.wide;
    player.add({
      name: "cost",
      el: root,
      dur: Math.max(sgEnd(at.sg), scEnd(at.sc), auEnd(at.au), moEnd(at.mo)),
      render: (t) => {
        sg(t, at.sg);
        sc(t, at.sc);
        au(t, at.au);
        mo(t, at.mo);
      },
    });
  } else {
    const at = AT.phone;
    const [a, b, c, d] = pieces as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    player.add({ name: "cost-strategist", el: a, dur: sgEnd(at.sg), render: (t) => sg(t, at.sg) });
    player.add({ name: "cost-script", el: b, dur: scEnd(at.sc), render: (t) => sc(t, at.sc) });
    player.add({ name: "cost-audience", el: c, dur: auEnd(at.au), render: (t) => au(t, at.au) });
    player.add({ name: "cost-moment", el: d, dur: moEnd(at.mo), render: (t) => mo(t, at.mo) });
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
      window.removeEventListener("resize", onResize);
      if (fitRaf) cancelAnimationFrame(fitRaf);
      fitRaf = 0;
      restoreStyle();
      restoreDrawing();
    },
  };
}
