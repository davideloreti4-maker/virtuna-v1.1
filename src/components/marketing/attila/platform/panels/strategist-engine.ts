/**
 * Panel 6, your strategist (a port of the prototype's s5.js panel 6). The result and the question stand at the top
 * from the start; when the chapter plays, Attila's answer streams in underneath, a word at a time and fast (as the app
 * streams it, so the frame is full within a second), with the curve sliding in while the first lines stream, then the
 * second line and the fix. Then it holds. Paused, and as its final frame, it shows the finished conversation; played
 * again after a pause, it streams again.
 *
 * One clock, on requestAnimationFrame, that stops once the answer is in. The words are the server markup's own.
 */
import { atOnce, changes, keep, rafClock } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";

/** A word every WORD ms; the first from FIRST; the curve at CURVE; a breath of GAP between the two lines; the fix
    FIX after the last word. */
const WORD = 18;
const FIRST = 80;
const CURVE = FIRST + 260;
const GAP = 300;
const FIX = 200;

export function createStrategist(root: HTMLElement): PanelEngine {
  const answer = root.querySelector<HTMLElement>(".sg-in");
  const [p1, p2] = [...root.querySelectorAll<HTMLElement>('[data-testid="answer-sentence"]')];
  const curve = root.querySelector(".sg-curve")?.closest<HTMLElement>(".sg-st");
  const fix = root.querySelector(".sg-fix")?.closest<HTMLElement>(".sg-st");
  if (!answer || !p1 || !p2 || !curve || !fix) return NOOP_ENGINE;
  const W1 = (p1.textContent ?? "").split(" ");
  const W2 = (p2.textContent ?? "").split(" ");
  const second = FIRST + W1.length * WORD + GAP;
  const fixAt = second + W2.length * WORD + FIX;
  const doneAt = fixAt + FIX;

  const moving = [answer, curve, fix];
  const restore = keep(moving, ["class", "style"], [p1, p2]);
  const w = changes();
  /** The answer `f` ms into its stream (null = not started: everything cleared). */
  const draw = (f: number | null) => {
    const words = (W: string[], from: number) => (f === null || f < from ? 0 : Math.min(W.length, Math.floor((f - from) / WORD) + 1));
    w.put("a", f !== null, (v) => answer.classList.toggle("on", v));
    w.put("p1", words(W1, FIRST), (n) => (p1.textContent = W1.slice(0, n).join(" ")));
    w.put("curve", f !== null && f >= CURVE, (v) => curve.classList.toggle("on", v));
    w.put("p2", words(W2, second), (n) => (p2.textContent = W2.slice(0, n).join(" ")));
    w.put("fix", f !== null && f >= fixAt, (v) => fix.classList.toggle("on", v));
  };
  const finished = () => atOnce(root, moving, () => draw(doneAt));

  let t = 0;
  /* still: finished, waiting to play; streaming; held: streamed in full, holding until the chapter is left */
  let state: "still" | "streaming" | "held" = "still";
  let destroyed = false;
  const clock = rafClock((dt) => {
    t += dt;
    draw(t);
    if (t >= doneAt) {
      clock.stop();
      state = "held";
    }
  });
  const stop = () => {
    clock.stop();
    if (state === "streaming") finished();
    state = "still";
  };

  return {
    play() {
      if (destroyed || state !== "still") return;
      /* cleared at once, then it streams */
      atOnce(root, moving, () => draw(null));
      t = 0;
      state = "streaming";
      clock.start();
    },
    pause() {
      if (!destroyed) stop();
    },
    finalFrame() {
      if (!destroyed) stop();
    },
    destroy() {
      if (destroyed) return;
      clock.stop();
      destroyed = true;
      w.forget();
      restore();
    },
  };
}
