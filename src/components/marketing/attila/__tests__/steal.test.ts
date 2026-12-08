/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LABELS } from "../platform/panels/chat";
import { createSteal } from "../steal/steal-engine";
import StealScreens from "../steal/steal-screens";
import { BRIEF, FINAL, HOLD, LOOP, SCORE, stealAt } from "../steal/steal-script";

describe("section 1's story, as a timeline", () => {
  it("goes Discover → the video's page → the sheet → the chat → the card → the hook tested, then closes in", () => {
    expect(stealAt(0.5)).toMatchObject({ video: 0, sheet: 0, chat: 0, card: false });
    expect(stealAt(2.3).cardPress).toBe(true);
    expect(stealAt(3.2).video).toBe(1);
    expect(stealAt(3.9).remixPress).toBe(true);
    expect(stealAt(5.4)).toMatchObject({ sheet: 1, typed: BRIEF });
    expect(stealAt(5.8).goPress).toBe(true);
    expect(stealAt(6.8)).toMatchObject({ chat: 1, link: 1, card: false });
    expect(stealAt(8)).toMatchObject({ card: true, rise: 1, gauge: "empty" });
    expect(stealAt(9).gauge).toBe("running");
    expect(stealAt(11)).toMatchObject({ gauge: "done", value: SCORE });
    expect(stealAt(11.6).zoom).toBeCloseTo(1.15, 5);
    expect(stealAt(12.95).all).toBe(0);
    expect(stealAt(1 + LOOP)).toEqual(stealAt(1));
  });

  it("types her brief a letter at a time, never past it", () => {
    const lengths = [4.7, 4.9, 5.1, 5.3, 6].map((t) => stealAt(t).typed.length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(stealAt(4.6).typed).toBe("");
    expect(stealAt(6).typed).toBe(BRIEF);
  });

  it("holds, for reduced motion, the card with the hook's number, closed in on", () => {
    expect(HOLD).toBeLessThan(12.4);
    expect(FINAL).toMatchObject({ all: 1, chat: 1, card: true, gauge: "done", value: SCORE });
    expect(FINAL.zoom).toBeCloseTo(1.15, 5);
  });
});

describe("section 1's player, on the screens' own markup", () => {
  let win: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div data-app-window="steal">${renderToStaticMarkup(createElement(StealScreens))}</div>`;
    win = document.querySelector<HTMLElement>("[data-app-window]")!;
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });
  const q = (k: string) => win.querySelector<HTMLElement>(`[data-sx="${k}"]`)!;

  it("stands at Discover, whole, when made: nothing slid in, the card not there yet, the slot empty", () => {
    const e = createSteal(win);
    expect(Number(q("all").style.opacity)).toBe(1);
    expect(q("video").style.transform).toBe("translateX(100.00%)");
    expect(q("chat").style.transform).toBe("translateX(100.00%)");
    expect(q("card").style.visibility).toBe("hidden");
    expect(q("typed").textContent).toBe("");
    e.destroy();
  });

  it("plays on its clock, and its final frame is the card with 64 would stop to watch", () => {
    const e = createSteal(win);
    e.play();
    vi.advanceTimersByTime(3500);
    expect(q("video").style.transform).toBe("translateX(0.00%)");
    e.finalFrame();
    expect(q("chat").style.transform).toBe("translateX(0.00%)");
    expect(q("card").style.visibility).toBe("");
    const slot = q("card").querySelector(".ax-slot")!;
    expect(slot.getAttribute("data-g")).toBe("done");
    expect(slot.querySelector("[data-slot-label]")!.textContent).toBe(LABELS.wouldStop);
    expect(slot.querySelector(".ax-g-n")!.textContent).toBe(String(SCORE));
    expect(q("zoom").style.transform).toMatch(/^scale\(1\.15/);
    expect(vi.getTimerCount()).toBe(0);
    e.restart();
    expect(q("chat").style.transform).toBe("translateX(100.00%)");
    e.destroy();
  });
});
