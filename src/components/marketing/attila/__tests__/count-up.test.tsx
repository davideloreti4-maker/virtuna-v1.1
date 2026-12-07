/** @vitest-environment happy-dom */
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import { DatasetCount, runFrom } from "../count-up";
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

beforeEach(() => {
  vi.useFakeTimers({
    now: NOW,
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  hidden(false);
});
afterEach(() => {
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

  it("with reduced motion is set once to the figure now and does not move", () => {
    motion(true);
    const { container } = render(<DatasetCount />);
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS * 5));
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
  });

  it("runs up from the highest round figure with as many digits", () => {
    expect(runFrom(10_313_914)).toBe(10_000_000);
    expect(runFrom(999)).toBe(900);
  });
});
