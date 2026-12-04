/**
 * Panel 4, what's blowing up in her niche: the proven videos drift by (s5.css `dv-go` / `dv-back`). The first row
 * moves left, one lap (half its length: it holds its list twice) every 80 s; on desktop a second row moves right, one
 * lap every 92 s, starting half a lap along (where the server put it). Phones show the first row only.
 *
 * One clock, on requestAnimationFrame, running only while the panel plays; a pause holds the rows where they are and
 * playing again goes on from there, as the prototype's paused animation does.
 */
import { changes, keep, rafClock } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";

/** One lap of each row, ms. */
export const GO_LAP = 80000;
export const BACK_LAP = 92000;
/** The gap between two cards: a lap is half the row plus half a gap. */
const GAP = 12;

/** A row `k` (0..1) along its lap (the prototype's keyframes: 0 → translateX(calc(-50% - 6px))). */
const shift = (k: number) => `translateX(calc(${(-50 * k).toFixed(4)}% - ${((GAP / 2) * k).toFixed(3)}px))`;

export function createDiscover(root: HTMLElement): PanelEngine {
  const rows = [...root.querySelectorAll<HTMLElement>(".dv-tr")];
  if (rows.length !== 2) return NOOP_ENGINE;
  const [go, back] = rows as [HTMLElement, HTMLElement];
  const restore = keep(rows, ["style"]);
  const w = changes();

  let t = 0; /* ms the rows have drifted */
  let destroyed = false;
  const draw = () => {
    const k = (t % GO_LAP) / GO_LAP;
    const kb = 1 - (t % BACK_LAP) / BACK_LAP;
    w.put("go", shift(k), (v) => (go.style.transform = v));
    w.put("back", shift(kb), (v) => (back.style.transform = v));
  };
  const clock = rafClock((dt) => {
    t += dt;
    draw();
  });
  const still = () => {
    clock.stop();
    t = 0;
    w.forget();
    restore();
  };

  return {
    play() {
      if (!destroyed) clock.start();
    },
    pause() {
      clock.stop();
    },
    finalFrame() {
      if (!destroyed) still();
    },
    destroy() {
      if (destroyed) return;
      still();
      destroyed = true;
    },
  };
}
