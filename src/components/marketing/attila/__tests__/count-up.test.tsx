/** @vitest-environment happy-dom */
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import { DatasetCount, runFrom } from "../count-up";
import styles from "../landing.module.css";
import { setPaused } from "../pause";
import { count, DATASET_TICK_MS, datasetAt, SCALE } from "../scale";

const DAY = 86_400_000;
/** Three days after the count: 10,313,914. */
const NOW = Date.parse(SCALE.datasetSince) + 3 * DAY;

function motion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: reduce && q.includes("prefers-reduced-motion"),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}
function hidden(on: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => on });
}
/** The figure a reader hears, and the one on screen. */
function parts(root: HTMLElement) {
  const [said, moving] = root.querySelectorAll("b > span");
  return { said: said!.textContent, moving: moving!.textContent, movingHidden: moving!.getAttribute("aria-hidden") };
}
/** The moving copy's characters, one span each once the page runs. */
function cells(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>("b > span[aria-hidden] > span")];
}
/** The characters rolling in now. */
function rolling(root: HTMLElement) {
  return cells(root).filter((c) => c.classList.contains(styles.roll!));
}

beforeEach(() => {
  vi.useFakeTimers({
    now: NOW,
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  hidden(false);
});
afterEach(() => {
  setPaused(false);
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("DatasetCount", () => {
  it("is written by the server as the counted figure, never more", () => {
    const html = renderToString(<DatasetCount />);
    expect(html.split(count(SCALE.dataset)).length - 1).toBe(2);
    expect(html).not.toContain(count(datasetAt(NOW)));
  });

  it("counts up to the figure now, then grows one video at a time", () => {
    motion(false);
    const { container } = render(<DatasetCount />);
    act(() => vi.advanceTimersByTime(2600));
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS));
    expect(parts(container).moving).toBe(count(datasetAt(NOW) + 1));
    // a reader hears one figure, the counted one; the moving copy is hidden from them
    expect(parts(container).said).toBe(count(SCALE.dataset));
    expect(parts(container).movingHidden).toBe("true");
  });

  it("stands still while the tab is hidden and catches up on return", () => {
    motion(false);
    const { container } = render(<DatasetCount />);
    act(() => vi.advanceTimersByTime(2600));
    const before = parts(container).moving;
    hidden(true);
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS * 3));
    expect(parts(container).moving).toBe(before);
    hidden(false);
    act(() => vi.advanceTimersByTime(1000));
    expect(parts(container).moving).toBe(count(datasetAt(Date.now())));
  });

  it("holds while the page is paused and catches up on play", () => {
    motion(false);
    const { container } = render(<DatasetCount />);
    act(() => vi.advanceTimersByTime(2600));
    const before = parts(container).moving;
    act(() => setPaused(true));
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS * 3));
    expect(parts(container).moving).toBe(before);
    expect(rolling(container)).toEqual([]);
    act(() => setPaused(false));
    act(() => vi.advanceTimersByTime(1000));
    expect(parts(container).moving).toBe(count(datasetAt(Date.now())));
    expect(parts(container).moving).not.toBe(before);
  });

  it("with reduced motion is set once to the figure now and does not move", () => {
    motion(true);
    const { container } = render(<DatasetCount />);
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS * 5));
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
  });

  it("on a live tick rolls in only the digits that changed; the rest, commas too, stay the same nodes", () => {
    motion(false);
    const { container } = render(<DatasetCount />);
    act(() => vi.advanceTimersByTime(2600));
    const before = cells(container);
    const was = before.map((c) => c.textContent);
    expect(was.join("")).toBe(count(datasetAt(NOW))); // 10,313,914: one span a character
    expect(rolling(container)).toEqual([]);
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS));
    const after = cells(container);
    expect(after.map((c) => c.textContent).join("")).toBe(count(datasetAt(NOW) + 1)); // 10,313,915
    // the same nodes; only the last one's text changed, and only it rolls
    after.forEach((c, i) => expect(c).toBe(before[i]));
    expect(after.flatMap((c, i) => (c.textContent === was[i] ? [] : [i]))).toEqual([after.length - 1]);
    expect(rolling(container)).toEqual([after.at(-1)]);
    // the roll's class goes when its animation ends, so the next change can roll again
    act(() => {
      after.at(-1)!.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(rolling(container)).toEqual([]);
  });

  it("on a carry rolls every digit that changed (…19 → …20); the rest keep their nodes and stay still", () => {
    // half way between two videos, on a figure ending in 9
    vi.setSystemTime(NOW + 5.5 * DATASET_TICK_MS);
    motion(false);
    const { container } = render(<DatasetCount />);
    act(() => vi.advanceTimersByTime(2600));
    const before = cells(container);
    const was = before.map((c) => c.textContent);
    expect(was.join("")).toBe(count(datasetAt(Date.now())));
    expect(was.join("")).toMatch(/19$/);
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS));
    const after = cells(container);
    expect(after.map((c) => c.textContent).join("")).toMatch(/20$/);
    expect(after.map((c) => c.textContent).join("")).toBe(count(datasetAt(Date.now())));
    after.forEach((c, i) => expect(c).toBe(before[i]));
    expect(after.flatMap((c, i) => (c.textContent === was[i] ? [] : [i]))).toEqual([after.length - 2, after.length - 1]);
    expect(rolling(container)).toEqual([after.at(-2), after.at(-1)]);
  });

  it("never rolls during the opening run: every frame is a plain write", () => {
    motion(false);
    const { container } = render(<DatasetCount />);
    const seen = new Set<string>();
    for (let t = 0; t < 2600; t += 16) {
      act(() => vi.advanceTimersByTime(16));
      seen.add(parts(container).moving!);
      expect(rolling(container)).toEqual([]);
    }
    // it did run: many figures went by, ending on the figure now
    expect(seen.size).toBeGreaterThan(20);
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
  });

  it("with reduced motion writes the characters with no roll, and nothing rolls later", () => {
    motion(true);
    const { container } = render(<DatasetCount />);
    // the counted figure became the figure now (10,283,914 → 10,313,914): changed characters, none rolling
    expect(cells(container).map((c) => c.textContent).join("")).toBe(count(datasetAt(NOW)));
    expect(rolling(container)).toEqual([]);
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS * 3));
    expect(rolling(container)).toEqual([]);
  });

  it("runs up from the highest round figure with as many digits", () => {
    expect(runFrom(10_313_914)).toBe(10_000_000);
    expect(runFrom(999)).toBe(900);
  });
});
