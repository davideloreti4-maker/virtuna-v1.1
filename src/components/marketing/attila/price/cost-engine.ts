/**
 * The Attila pieces beside what creators pay today (cost.tsx), as a player. Each piece comes in the way that part comes
 * in in the app, and by opacity and transform only:
 * - the strategist's answer streams in a word at a time (thread-next/streamed-text.tsx);
 * - the script's beats land one after another, then its button (globals.css `thread-rise`: 6 px, 70 ms apart);
 * - the group's sheet opens (the app's dialog: a fade and a small zoom, 200 ms);
 * - the moment comes in after the result's first block (result/landing.tsx `rest`: opacity).
 * Wide, the column plays as one when it scrolls in, row after row; on a phone each piece plays as it comes into view.
 *
 * cost.tsx draws the final frame; `createCost` (the scroll player) moves it. Made, it shows the start; `destroy()` puts
 * the server's markup back. The parts are found by their plain class names.
 */
import { keep } from "../platform/panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../platform/use-panel-engine";
import { c01, createScrollPlayer, EASE_OUT, fade, IN, OUT, paint } from "./scroll-player";

/** The answer's words stream in this far apart, with a breath between its two paragraphs (s). */
const WORD = 0.034;
const BREATH = 0.22;
/** The script's parts land this far apart, rising this far (s, px): the app's. */
const LAND_STEP = 0.07;
const RISE = 6;
/** The sheet opens over this long, from this scale (s): the app's dialog. */
const SHEET = 0.2;
const ZOOM = 0.95;
/** The moment comes in over this long (s). */
const MOMENT = 0.5;
/** Wide, the rows start ROW s apart, one track for the column; on a phone each piece is its own track. */
const ROW = 0.32;
const AT = {
  wide: { sg: 0.25, sc: ROW + 0.15, au: 2 * ROW + 0.1, mo: 3 * ROW },
  phone: { sg: 0.2, sc: 0.15, au: 0.1, mo: 0.1 },
} as const;
/** The column plays as one from this width (price.module.css lays the pieces beside the costs there). */
const WIDE = "(min-width: 1024px)";

export function createCost(root: HTMLElement): PanelEngine {
  const all = <T extends Element>(s: string) => [...root.querySelectorAll<T>(s)];
  const one = <T extends Element>(s: string) => root.querySelector<T>(s);
  const answer = all<HTMLElement>(".cs-sg-p").map((p) => [...p.children] as HTMLElement[]);
  const lands = all<HTMLElement>(".cs-sc .ax-land");
  const sheet = one<HTMLElement>(".cs-au .ax-sheet");
  const moment = one<HTMLElement>(".cs-mo .ax-moc");
  const pieces = all<HTMLElement>(".cs-row:not(.cs-tot) .cs-att");
  const [w1, w2] = answer;
  if (!w1?.length || !w2?.length || !lands.length || !sheet || !moment || pieces.length !== 4) return NOOP_ENGINE;
  const restore = keep([...w1, ...w2, ...lands, sheet, moment], ["style"]);

  /* the strategist: the answer streams in a word at a time */
  const second = (at: number) => at + w1.length * WORD + BREATH;
  const sg = (t: number, at: number) => {
    w1.forEach((w, i) => paint(w, fade(t, at + i * WORD, OUT)));
    const t2 = second(at);
    w2.forEach((w, i) => paint(w, fade(t, t2 + i * WORD, OUT)));
  };
  const sgEnd = (at: number) => second(at) + (w2.length - 1) * WORD + OUT;
  /* the script: its beats land one after another, then its button */
  const sc = (t: number, at: number) =>
    lands.forEach((el, k) => {
      const q = fade(t, at + k * LAND_STEP);
      paint(el, q, (1 - q) * RISE);
    });
  const scEnd = (at: number) => at + (lands.length - 1) * LAND_STEP + IN;
  /* the audience: the group's sheet opens */
  const au = (t: number, at: number) => {
    const q = EASE_OUT(c01((t - at) / SHEET));
    sheet.style.opacity = q >= 0.999 ? "" : q.toFixed(3);
    sheet.style.transform = q >= 0.999 ? "" : `scale(${(ZOOM + (1 - ZOOM) * q).toFixed(4)})`;
    if (sheet.getAttribute("style") === "") sheet.removeAttribute("style");
  };
  const auEnd = (at: number) => at + SHEET;
  /* the moment comes in */
  const mo = (t: number, at: number) => paint(moment, fade(t, at, MOMENT));
  const moEnd = (at: number) => at + MOMENT;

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
      restore();
    },
  };
}
