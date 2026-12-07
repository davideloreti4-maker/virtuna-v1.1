/**
 * Make it yours: one exchange in the app's chat, every step a state the app has.
 *
 * The thread opens on her turn, the proven video's link (the Remix skill takes a pasted link; Home's row and the
 * video's page hand the same link to it). The remix card lands: the source, HER adapted hook, "Simulate the hook", the
 * format's four steps, "Script it". She presses "Script it", which sends "Write the script from this hook." as her
 * turn, and the script card lands. She presses the chip "Hooks for this", and five hooks land NOT simulated ("5 hooks",
 * an empty gauge on every row, "Simulate all 5"). She presses "Simulate all 5": the rows are simulated one after
 * another, and only then do the numbers, "Best" and "Script the best" stand. Then it holds; played again after the
 * chapter was left, it starts again.
 *
 * One clock, on requestAnimationFrame, read as one state (`stateAt`). A part is shown, then lands (the app's rise, in
 * app.module.css); a reset, and the final frame, land at once. When a part takes its room the thread above it is slid
 * up by a transform, never laid out frame by frame.
 */
import { SAMPLE } from "../../sample";
import { atOnce, changes, keep, rafClock } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";
import { packAt, packDone, packOf, packSettled, type PackState } from "./pack-engine";

/** Her first turn: the link of the video she remixes, as a TikTok link reads. */
export const LINK = `https://www.tiktok.com/${SAMPLE.proven[0]!.by}/video/7441093355829`;

/** The exchange's moments, ms in. A press holds a button down for PRESS; a part lands LAND after it is shown. */
export const AT = { remix: 700, script: 3900, scriptCard: 4600, hooksAsk: 8000, hooksCard: 8700, all: 11300 } as const;
const PRESS = 250;
const LAND = 40;
/** The thread's parts in order (u0 is there from the start), and when each is shown. */
const PARTS = [
  ["u0", 0],
  ["m1", AT.remix],
  ["u1", AT.script],
  ["m2", AT.scriptCard],
  ["u2", AT.hooksAsk],
  ["m3", AT.hooksCard],
] as const;
const SCORES = SAMPLE.hooks.map((h) => h.score);
/** The exchange has played: every hook has its number and the last count has ended. */
export const END = AT.all + packSettled(SCORES.length);

type State = {
  /** how many parts are shown, and how many have landed */
  shown: number;
  landed: number;
  /** the button held down, if any */
  press: "go" | "chip" | "all" | null;
  pack: PackState;
};
const count = (f: number, delay: number) => PARTS.filter(([, at]) => f >= at + delay).length;
function stateAt(f: number): State {
  const within = (at: number) => f >= at - PRESS && f < at;
  return {
    shown: count(f, 0),
    landed: count(f, LAND),
    press: within(AT.script) ? "go" : within(AT.hooksAsk) ? "chip" : within(AT.all) ? "all" : null,
    pack: packAt(f - AT.all, SCORES),
  };
}
const FINAL: State = { shown: PARTS.length, landed: PARTS.length, press: null, pack: packDone(SCORES) };

export function createRemix(root: HTMLElement): PanelEngine {
  const parts = PARTS.map(([k]) => root.querySelector<HTMLElement>(`.ax-part[data-k="${k}"]`));
  const col = root.querySelector<HTMLElement>(".ax-col");
  const go = root.querySelector<HTMLElement>(".ax-go");
  const chip = [...root.querySelectorAll<HTMLElement>('.ax-part[data-k="m2"] .ax-chips span')].at(-1);
  const pack = packOf(root, SCORES);
  if (parts.some((p) => !p) || !col || !go || !chip || !pack) return NOOP_ENGINE;
  const P = parts as HTMLElement[];
  /* the chips and the mark stand under the latest answer only */
  const tails = P.map((p) => p.querySelector<HTMLElement>(".ax-tail"));
  const moving = [col, ...root.querySelectorAll<HTMLElement>(".ax-land, .ax-g-v, .ax-g-n, .ax-g-p, .ax-g-ring, .ax-bar i")];
  const restore = keep([...P, ...tails.flatMap((t) => (t ? [t] : [])), ...moving, go, chip, ...pack.els], ["class", "style", "hidden", "data-hk", "data-g"], pack.texts);

  const w = changes();
  let instant = true;
  const draw = (s: State) => {
    w.put("shown", s.shown, (n) => {
      const before = col.offsetHeight;
      P.forEach((p, i) => p.classList.toggle("in", i < n));
      tails.forEach((t, i) => t && (t.hidden = i !== n - 1));
      /* the part took its room at once: the thread is put back where it stood, then slides up to make the room */
      const grew = col.offsetHeight - before;
      if (instant || !(grew > 0)) return;
      col.style.transition = "none";
      col.style.transform = `translateY(${grew}px)`;
      void col.offsetHeight;
      col.style.transition = "";
      col.style.transform = "";
    });
    w.put("landed", s.landed, (n) => P.forEach((p, i) => p.classList.toggle("on", i < n)));
    w.put("go", s.press === "go", (v) => go.classList.toggle("press", v));
    w.put("chip", s.press === "chip", (v) => chip.classList.toggle("press", v));
    w.put("all", s.press === "all", (v) => pack.all.classList.toggle("press", v));
    pack.draw(s.pack);
  };
  const jump = (s: State) => {
    instant = true;
    atOnce(root, moving, () => draw(s));
    instant = false;
  };

  let t = 0; /* ms since this play started */
  let destroyed = false;
  const clock = rafClock((dt) => {
    t += dt;
    draw(stateAt(t));
    if (t >= END) clock.stop(); /* it holds: the hooks, simulated */
  });

  /* made, it waits at the start: her link, nothing answered yet */
  jump(stateAt(0));

  return {
    play() {
      if (destroyed || clock.running) return;
      /* from the top, also after it has played through and the chapter was left */
      t = 0;
      jump(stateAt(0));
      clock.start();
    },
    pause() {
      clock.stop();
    },
    finalFrame() {
      if (destroyed) return;
      clock.stop();
      jump(FINAL);
    },
    destroy() {
      if (destroyed) return;
      clock.stop();
      destroyed = true;
      w.forget();
      pack.forget();
      restore();
    },
  };
}
