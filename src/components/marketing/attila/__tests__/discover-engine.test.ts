/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiscoverPanel } from "../platform/panels/discover";
import { BACK_LAP, createDiscover, GO_LAP } from "../platform/panels/discover-engine";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(DiscoverPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".dv")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

/** How far along its lap a row stands (0..1), read off its transform: translateX(calc(-a% - bpx)), a = 50 x lap. */
const lap = (i: number) => {
  const tr = root.querySelectorAll<HTMLElement>(".dv-tr")[i]!.style.transform;
  if (!tr) return null;
  const m = /calc\((-?[\d.]+)% - ([\d.]+)px\)/.exec(tr);
  return m ? -Number(m[1]) / 50 : NaN;
};

describe("what's blowing up: the proven videos drift", () => {
  it("changes nothing when made", () => {
    const server = root.innerHTML;
    const d = createDiscover(root);
    expect(root.innerHTML).toBe(server);
    d.destroy();
  });

  it("drifts the first row left over an 80 s lap and the second row right over 92 s, while it plays", () => {
    const d = createDiscover(root);
    d.play();
    vi.advanceTimersByTime(20);
    vi.advanceTimersByTime(GO_LAP / 4);
    expect(lap(0)).toBeCloseTo(0.25, 2);
    /* the second row starts half a row along (where the server put it) and comes back toward 0 */
    expect(lap(1)).toBeCloseTo(1 - GO_LAP / 4 / BACK_LAP, 2);
    vi.advanceTimersByTime(GO_LAP * 0.75 + 16);
    /* a full lap: back to the start, without a seam (the row is its list twice) */
    expect(lap(0)!).toBeLessThan(0.01);
    d.destroy();
  });

  it("holds where it is when paused, and goes on from there when played again", () => {
    const d = createDiscover(root);
    d.play();
    vi.advanceTimersByTime(10000);
    d.pause();
    const held = lap(0)!;
    expect(held).toBeGreaterThan(0.1);
    vi.advanceTimersByTime(10000);
    expect(lap(0)).toBe(held);
    d.play();
    vi.advanceTimersByTime(4000);
    expect(lap(0)!).toBeGreaterThan(held);
    expect(lap(0)!).toBeLessThan(held + 0.06);
    d.destroy();
  });

  it("holds the rows at their start as its final frame", () => {
    const server = root.innerHTML;
    const d = createDiscover(root);
    d.play();
    vi.advanceTimersByTime(5000);
    d.finalFrame();
    expect(root.innerHTML).toBe(server);
    vi.advanceTimersByTime(5000);
    expect(root.innerHTML).toBe(server);
    d.destroy();
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.innerHTML;
    const d = createDiscover(root);
    d.play();
    vi.advanceTimersByTime(7000);
    d.destroy();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    d.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
