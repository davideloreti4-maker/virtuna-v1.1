/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StrategistPanel } from "../platform/panels/strategist";
import { createStrategist } from "../platform/panels/strategist-engine";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(StrategistPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".sg")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const ask = () => {
  const [p1, p2] = [...root.querySelectorAll('[data-testid="answer-sentence"]')].map((p) => p.textContent!);
  return {
    q: root.querySelector(".sg-q")!.textContent,
    answer: root.querySelector(".sg-in")!.classList.contains("on"),
    p1: p1!,
    p2: p2!,
    curve: root.querySelector(".sg-curve")!.closest(".sg-st")!.classList.contains("on"),
    fix: root.querySelector(".sg-fix")!.closest(".sg-st")!.classList.contains("on"),
  };
};
const P1 = "A third left before anything was on screen. You say hello first, and four groups don’t wait: Fast scrollers, Savers, From other niches and Searchers.";
const P2 = "Open on the receipt instead, and say hello later.";
const DONE = { q: "Why did they scroll at 0:03?", answer: true, p1: P1, p2: P2, curve: true, fix: true };

describe("your strategist: the answer types itself in under the question", () => {
  it("is served finished, and stays finished once made, before it plays", () => {
    expect(ask()).toEqual(DONE);
    const server = root.innerHTML;
    const s = createStrategist(root);
    expect(root.innerHTML).toBe(server);
    s.destroy();
  });

  it("keeps the result and the question at the top; streams the answer, then the curve, then the fix; then holds", () => {
    const s = createStrategist(root);
    s.play();
    vi.advanceTimersByTime(10);
    /* the answer is cleared at once, the question stays */
    expect(ask()).toMatchObject({ q: DONE.q, p1: "", p2: "", curve: false, fix: false });
    vi.advanceTimersByTime(200);
    const early = ask();
    expect(early.answer).toBe(true);
    expect(early.p1.length).toBeGreaterThan(0);
    expect(P1.startsWith(early.p1)).toBe(true);
    expect(early.p1).not.toBe(P1);
    vi.advanceTimersByTime(250); // the curve slides in while the first lines stream
    expect(ask().curve).toBe(true);
    vi.advanceTimersByTime(500);
    expect(ask()).toMatchObject({ p1: P1, fix: false });
    vi.advanceTimersByTime(800);
    expect(ask()).toEqual(DONE);
    /* it holds: nothing is scheduled any more, and playing again changes nothing */
    expect(vi.getTimerCount()).toBe(0);
    s.play();
    vi.advanceTimersByTime(200);
    expect(ask()).toEqual(DONE);
    s.destroy();
  });

  it("shows the finished conversation when paused, and streams it again when played after that", () => {
    const s = createStrategist(root);
    s.play();
    vi.advanceTimersByTime(300);
    s.pause();
    expect(ask()).toEqual(DONE);
    s.play();
    vi.advanceTimersByTime(200);
    expect(ask().p1).not.toBe(P1);
    s.destroy();
  });

  it("holds the finished conversation as its final frame", () => {
    const server = root.innerHTML;
    const s = createStrategist(root);
    s.play();
    vi.advanceTimersByTime(300);
    s.finalFrame();
    expect(ask()).toEqual(DONE);
    s.destroy();
    expect(root.innerHTML).toBe(server);
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.innerHTML;
    const s = createStrategist(root);
    s.play();
    vi.advanceTimersByTime(400);
    s.destroy();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    s.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
