/**
 * Your strategist: a plain answer in the app's chat (thread-next/streamed-text.tsx). Her video's result card and her
 * question stand in the thread from the start; when the chapter plays, the answer streams in under them a word at a
 * time and fast, as the app streams it, its two paragraphs a breath apart; when it has ended, what the app puts under
 * an ended answer comes in (Copy, the next-step chips, the chat's mark at rest). Then it holds. Paused, and as its
 * final frame, it shows the finished conversation; played again after a pause, it streams again.
 *
 * One clock, on requestAnimationFrame, that stops once the answer is in. The words are the server markup's own.
 *
 * The thread hangs from the view's foot, newest last. In a short frame (a phone) the finished answer would push her
 * question, and the answer's first line, out over the top: there the thread is held from the top instead, her question
 * first (`fit`), and what stands under the answer runs out under the foot. It is measured on the finished
 * conversation, so the thread stands still through the whole stream.
 */
import { atOnce, changes, keep, rafClock } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";

/** A word every WORD ms; the first from FIRST; a breath of GAP between the two paragraphs; what stands under the
    answer TAIL after its last word. */
const WORD = 18;
const FIRST = 80;
const GAP = 300;
const TAIL = 200;
/** Her question's place under the view's top when the thread is held from the top, in px. */
const PIN = 10;

export function createStrategist(root: HTMLElement): PanelEngine {
  const answer = root.querySelector<HTMLElement>('.ax-part[data-k="answer"]');
  const [p1, p2] = [...root.querySelectorAll<HTMLElement>('[data-testid="answer-sentence"]')];
  const tail = answer?.querySelector<HTMLElement>(".ax-tail");
  const view = root.querySelector<HTMLElement>(".ax-view");
  const col = root.querySelector<HTMLElement>(".ax-col");
  const ask = root.querySelector<HTMLElement>('.ax-part[data-k="ask"]');
  if (!answer || !p1 || !p2 || !tail || !view || !col || !ask) return NOOP_ENGINE;
  const W1 = (p1.textContent ?? "").split(" ");
  const W2 = (p2.textContent ?? "").split(" ");
  const second = FIRST + W1.length * WORD + GAP;
  const tailAt = second + W2.length * WORD + TAIL;
  const doneAt = tailAt + TAIL;

  const moving = [...answer.querySelectorAll<HTMLElement>(".ax-land")];
  const restore = keep([answer, tail, view, col, ...moving], ["class", "style", "hidden", "data-pin"], [p1, p2]);
  const w = changes();
  /** The answer `f` ms into its stream (null = not started: nothing under her question yet). */
  const draw = (f: number | null) => {
    const words = (W: string[], from: number) => (f === null || f < from ? 0 : Math.min(W.length, Math.floor((f - from) / WORD) + 1));
    w.put("a", f !== null, (v) => answer.classList.toggle("in", v));
    w.put("p1", words(W1, FIRST), (n) => (p1.textContent = W1.slice(0, n).join(" ")));
    w.put("p2", words(W2, second), (n) => (p2.textContent = W2.slice(0, n).join(" ")));
    w.put("tail", f !== null && f >= tailAt, (v) => {
      tail.hidden = !v;
      answer.classList.toggle("on", v);
    });
  };
  const finished = () => atOnce(root, moving, () => draw(doneAt));
  /* Where the thread hangs, measured on the finished conversation (call it only while that is what stands): from the
     foot when her question then shows, from the top with her question first when it would be over the view's top. A
     view with no height (not laid out) is left as the server wrote it. */
  const fit = () => {
    const room = view.clientHeight;
    const pin = room > 0 && room - col.offsetHeight + ask.offsetTop < PIN;
    if (pin) {
      view.setAttribute("data-pin", "");
      col.style.top = `${PIN - ask.offsetTop}px`;
    } else if (view.hasAttribute("data-pin")) {
      view.removeAttribute("data-pin");
      col.style.top = "";
    }
  };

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
      fit();
    }
  });
  const stop = () => {
    clock.stop();
    if (state === "streaming") finished();
    state = "still";
  };
  /* a new width wraps the words anew: measured again at once when the finished conversation stands, and otherwise
     when it next does (the stream's end, a pause, the next play) */
  const onResize = () => {
    if (!destroyed && state !== "streaming") fit();
  };
  window.addEventListener("resize", onResize);
  fit();

  return {
    play() {
      if (destroyed || state !== "still") return;
      /* the finished conversation stands: where the thread hangs is settled now, for the whole stream */
      fit();
      /* cleared at once, then it streams */
      atOnce(root, moving, () => draw(null));
      t = 0;
      state = "streaming";
      clock.start();
    },
    pause() {
      if (destroyed) return;
      stop();
      fit();
    },
    finalFrame() {
      if (destroyed) return;
      stop();
      fit();
    },
    destroy() {
      if (destroyed) return;
      clock.stop();
      destroyed = true;
      window.removeEventListener("resize", onResize);
      w.forget();
      restore();
    },
  };
}
