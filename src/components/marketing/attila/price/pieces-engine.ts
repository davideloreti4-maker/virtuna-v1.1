/**
 * The three app pieces under the plan cards (pieces.tsx), as data and as a player. Two of them are still, as they are
 * in the app (a simulated video's card, Discover's grid). The hook pack plays once when it scrolls in, through the
 * states the app's card has: it stands NOT simulated ("3 hooks", an empty gauge on every row), "Simulate all 3" is
 * pressed, the rows are simulated in turn, and only then do the numbers, "Best" and "Script the best" stand
 * (platform/panels/pack-engine.ts).
 *
 * pieces.tsx draws the final frame; `createPieces` (the scroll player) moves it. Made, it shows the start;
 * `destroy()` puts the server's markup back.
 */
import { keep } from "../platform/panel-kit";
import { packAt, packOf, packSettled } from "../platform/panels/pack-engine";
import { NOOP_ENGINE, type PanelEngine } from "../platform/use-panel-engine";
import { SAMPLE } from "../sample";
import { createScrollPlayer } from "./scroll-player";

/** The hooks shown (the first three: a pack of three is "3 hooks") and the proven videos shown (a row of the grid). */
export const HOOKS = SAMPLE.hooks.slice(0, 3);
export const PROVEN = SAMPLE.proven.slice(0, 2);
const SCORES = HOOKS.map((h) => h.score);

/** "Simulate all 3" is pressed this long after the pack scrolls in, and held down for PRESS (s). */
export const PRESS_AT = 0.9;
const PRESS = 0.25;

export function createPieces(root: HTMLElement): PanelEngine {
  const pack = packOf(root, SCORES);
  const piece = root.querySelector<HTMLElement>(".ax-pack")?.closest<HTMLElement>(".ap-pc");
  if (!pack || !piece) return NOOP_ENGINE;
  const restore = keep(pack.els, ["class", "style", "data-hk", "data-g"], pack.texts);

  const player = createScrollPlayer();
  player.add({
    name: "pieces-hooks",
    el: piece,
    dur: PRESS_AT + packSettled(SCORES.length) / 1000,
    render: (t) => {
      const press = t >= PRESS_AT - PRESS && t < PRESS_AT;
      if (pack.all.classList.contains("press") !== press) pack.all.classList.toggle("press", press);
      pack.draw(packAt((t - PRESS_AT) * 1000, SCORES));
    },
  });

  let destroyed = false;
  return {
    play: () => player.play(),
    pause: () => player.pause(),
    finalFrame: () => player.finalFrame(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      player.destroy();
      pack.forget();
      restore();
    },
  };
}
