/**
 * Moves a hook pack (chat.tsx `HooksCard`) through the states the app's card has (thread-next/pack-answer.tsx):
 * not tested ("5 hooks", empty gauges, "Test all 5 on your audience"), then, once "Test all" is pressed, each row in
 * turn (the one being tested turns its small ring, the ones after it wait dimmed, the progress line says "Testing 2 of
 * 5"), a score landing counts up from 0 in 700 ms, and at the end every number, "out of 100", "Best" under the leader
 * and "Script the best".
 *
 * `packAt(ms)` is the pack that many milliseconds after the press (before it: not tested), so a pause holds exactly
 * that moment; `packOf(root)` writes a state into the markup. Nothing here scores a hook by itself: the caller says
 * when "Test all" is pressed.
 */
import { changes } from "../panel-kit";

/** The progress line's words, as the app's pack says them (pack-answer.tsx `ProgressLine`): "Testing 2 of 5", and
 *  "Testing" alone for one. */
export const testingOf = (k: number, n: number) => (n > 1 ? `Testing ${k} of ${n}` : "Testing");

/** One hook's test, as the panel plays it (ms): the turn of each row. */
export const ROW_MS = 900;
/** A landing score counts up for this long (answer-gauge.tsx `COUNT_MS`). */
const COUNT_MS = 700;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export type RowState = "empty" | "waiting" | "running" | "done";
export type PackState = {
  hk: "unscored" | "running" | "scored";
  rows: readonly RowState[];
  /** each row's number as drawn */
  nums: readonly number[];
  /** rows done while the queue runs */
  done: number;
};

/** When every row has its number, ms after the press; a little later the last count has ended. */
export const packEnd = (n: number) => n * ROW_MS;
export const packSettled = (n: number) => packEnd(n) + COUNT_MS;

/** The pack `ms` after "Test all" was pressed; before the press (`ms < 0`) it is not tested. */
export function packAt(ms: number, scores: readonly number[]): PackState {
  const n = scores.length;
  if (ms < 0) return { hk: "unscored", rows: scores.map(() => "empty"), nums: scores.map(() => 0), done: 0 };
  const done = Math.min(n, Math.floor(ms / ROW_MS));
  return {
    hk: done >= n ? "scored" : "running",
    rows: scores.map((_, i) => (i < done ? "done" : i === done ? "running" : "waiting")),
    nums: scores.map((s, i) => (i < done ? Math.round(s * easeOut(Math.min(1, (ms - (i + 1) * ROW_MS) / COUNT_MS))) : 0)),
    done,
  };
}
/** The pack as the server draws it: every row tested, at rest. */
export const packDone = (scores: readonly number[]): PackState => ({ hk: "scored", rows: scores.map(() => "done"), nums: [...scores], done: scores.length });

/** The parts of a pack the player writes. Null when the markup is not there. */
export function packOf(root: ParentNode, scores: readonly number[]) {
  const pack = root.querySelector<HTMLElement>(".ax-pack");
  const rows = [...(pack?.querySelectorAll<HTMLElement>(".ax-row") ?? [])];
  const nums = rows.map((r) => r.querySelector<SVGTextElement>(".ax-g-n"));
  const bar = pack?.querySelector<HTMLElement>(".ax-bar i");
  const of = pack?.querySelector<HTMLElement>(".ax-prog span");
  const all = pack?.querySelector<HTMLElement>(".ax-all5");
  if (!pack || rows.length !== scores.length || nums.some((x) => !x) || !bar || !of || !all) return null;
  const n = scores.length;
  const w = changes();
  return {
    /** what `keep` must remember: the elements whose attributes change, and those whose text does */
    els: [pack, bar, all, ...rows] as Element[],
    texts: [of, ...nums.map((x) => x!)] as Element[],
    all,
    draw(s: PackState) {
      w.put("hk", s.hk, (v) => pack.setAttribute("data-hk", v));
      rows.forEach((r, i) => {
        w.put(`g${i}`, s.rows[i]!, (v) => r.setAttribute("data-g", v));
        w.put(`n${i}`, s.nums[i]!, (v) => (nums[i]!.textContent = String(v)));
      });
      /* the run in flight counts half, as the app's progress line does */
      w.put("bar", Math.max(0, Math.min(1, (s.done + 0.5) / n)).toFixed(3), (v) => (bar.style.transform = `scaleX(${v})`));
      w.put("of", testingOf(Math.min(s.done + 1, n), n), (v) => (of.textContent = v));
    },
    forget: () => w.forget(),
  };
}
