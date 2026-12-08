/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ASK, P1, P2, StrategistPanel } from "../platform/panels/strategist";
import { createStrategist } from "../platform/panels/strategist-engine";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(StrategistPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".ax-screen")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const answer = () => root.querySelector<HTMLElement>('.ax-part[data-k="answer"]')!;
const lines = () => [...root.querySelectorAll('[data-testid="answer-sentence"]')].map((p) => p.textContent);
const tail = () => !root.querySelector<HTMLElement>(".ax-tail")!.hidden;

describe("your strategist: a plain answer in the app's chat", () => {
  it("names who left and a fix the video can show", () => {
    expect(P1).toBe("A third left before any food was on screen. You say hello first, and Fast scrollers don’t wait.");
    expect(P2).toBe("Open on the finished meals, and say hello after.");
  });

  it("is served as the finished conversation: her video's card, her question, the answer, what stands under an ended answer", () => {
    expect(root.querySelector('.ax-part[data-k="ask"]')!.textContent).toBe(ASK);
    expect(lines()).toEqual([P1, P2]);
    expect(tail()).toBe(true);
    expect([...root.querySelectorAll(".ax-chips span")].map((c) => c.textContent)).toEqual(["Give me ideas", "Write hooks", "Draft a script"]);
    expect(root.querySelector(".ax-copy")).not.toBeNull();
    expect(root.querySelector(".ax-mk")).not.toBeNull();
  });

  it("shows the app's result card above the question, not a card of its own making", () => {
    const card = root.querySelector(".ax-card")!;
    expect(card.querySelector(".ax-say")!.textContent).toBe("A third leave by 0:03.");
    expect(card.querySelector(".ax-dial")!.getAttribute("aria-label")).toBe("46% watch to the end");
    expect(card.querySelector(".ax-pri")!.textContent).toBe("Open simulation");
    expect(card.querySelector(".ax-cv p")!.textContent).toBe("0:000:29");
    /* her turn before it is the video's tile */
    expect(root.querySelector(".ax-tile")!.getAttribute("aria-label")).toBe("Video, 0:29");
  });

  it("has none of the invented parts: no context card, no chart in the answer, no button of its own, no link", () => {
    expect(root.querySelector(".sg-ctx, .sg-curve, .sg-fix, .ch-m, .amk")).toBeNull();
    expect(answer().querySelector("svg.ax-mk")).not.toBeNull();
    expect(answer().querySelectorAll(".ax-txt svg")).toHaveLength(0);
    expect(root.querySelector("a")).toBeNull();
    expect(root.textContent).not.toMatch(/Simulate the new opening|Message Attila|left$/);
    expect(root.querySelector(".ax-field p")!.textContent).toBe("Reply…");
  });

  it("changes nothing when made, then streams the answer a word at a time when it plays", () => {
    const server = root.outerHTML;
    const s = createStrategist(root);
    expect(root.outerHTML).toBe(server);
    s.play();
    /* cleared at once: her question stands, nothing under it yet */
    expect(answer().classList.contains("in")).toBe(false);
    expect(lines()).toEqual(["", ""]);
    vi.advanceTimersByTime(200);
    const [first] = lines();
    expect(answer().classList.contains("in")).toBe(true);
    expect(first!.length).toBeGreaterThan(0);
    expect(P1.startsWith(first!)).toBe(true);
    expect(first).not.toBe(P1);
    expect(tail()).toBe(false); // Copy and the chips come once the answer has ended
    vi.advanceTimersByTime(3000);
    expect(lines()).toEqual([P1, P2]);
    expect(tail()).toBe(true);
    /* it holds: the clock has stopped */
    expect(vi.getTimerCount()).toBe(0);
    s.destroy();
  });

  it("shows the finished conversation when paused mid-stream, and streams again when played", () => {
    const s = createStrategist(root);
    s.play();
    vi.advanceTimersByTime(250);
    s.pause();
    expect(lines()).toEqual([P1, P2]);
    expect(tail()).toBe(true);
    s.play();
    expect(lines()).toEqual(["", ""]);
    s.finalFrame();
    expect(lines()).toEqual([P1, P2]);
    s.destroy();
  });

  /* The test DOM lays nothing out, so the three sizes the engine reads are given: the view's height, the finished
     thread's height, and how far down the thread her question starts. */
  const sized = (viewH: number, colH: number, askTop: number) => {
    const view = root.querySelector<HTMLElement>(".ax-view")!;
    const col = root.querySelector<HTMLElement>(".ax-col")!;
    const ask = root.querySelector<HTMLElement>('.ax-part[data-k="ask"]')!;
    Object.defineProperty(view, "clientHeight", { configurable: true, get: () => viewH });
    Object.defineProperty(col, "offsetHeight", { configurable: true, get: () => colH });
    Object.defineProperty(ask, "offsetTop", { configurable: true, get: () => askTop });
    return { view, col };
  };

  it("in a frame the finished answer fits, hangs the thread from the foot as served: nothing pinned", () => {
    /* the 640 stage: a 506 view, a 618 thread, her question 330 down it, so 218 under the view's top */
    const { view, col } = sized(506, 618, 330);
    const server = root.outerHTML;
    const s = createStrategist(root);
    expect(root.outerHTML).toBe(server);
    s.play();
    vi.advanceTimersByTime(3000);
    expect(view.hasAttribute("data-pin")).toBe(false);
    expect(col.style.top).toBe("");
    s.destroy();
  });

  it("in a short frame holds the thread from the top with her question first, through the whole stream", () => {
    /* a phone: a 290 view, an 896 thread, her question 512 down it: hung from the foot it would stand 94 px over the top */
    const { view, col } = sized(290, 896, 512);
    const server = root.outerHTML;
    const s = createStrategist(root);
    expect(view.hasAttribute("data-pin")).toBe(true);
    /* her question 10 px under the view's top */
    expect(col.style.top).toBe("-502px");
    s.play();
    vi.advanceTimersByTime(200);
    expect(lines()[0]).not.toBe(P1);
    expect(col.style.top, "the thread stands still while the answer streams").toBe("-502px");
    vi.advanceTimersByTime(3000);
    expect(lines()).toEqual([P1, P2]);
    expect(col.style.top).toBe("-502px");
    s.destroy();
    expect(root.outerHTML, "destroyed, the server's markup is back").toBe(server);
  });

  it("measures again when the window's width changes, but never in the middle of a stream", () => {
    const { view, col } = sized(290, 896, 512);
    const s = createStrategist(root);
    expect(view.hasAttribute("data-pin")).toBe(true);
    /* mid-stream the thread is shorter than it will be (here it would fit): a resize then must not decide on that */
    s.play();
    vi.advanceTimersByTime(200);
    sized(290, 640, 512);
    window.dispatchEvent(new Event("resize"));
    expect(view.hasAttribute("data-pin"), "still held from the top mid-stream").toBe(true);
    expect(col.style.top).toBe("-502px");
    /* the stream ends on the finished thread, measured then: too long for the view, as before */
    sized(290, 896, 512);
    vi.advanceTimersByTime(3000);
    expect(view.hasAttribute("data-pin")).toBe(true);
    /* wider: the answer wraps into fewer lines and her question shows from the foot */
    sized(506, 618, 330);
    window.dispatchEvent(new Event("resize"));
    expect(view.hasAttribute("data-pin")).toBe(false);
    expect(col.style.top).toBe("");
    const off = vi.spyOn(window, "removeEventListener");
    s.destroy();
    expect(off, "destroyed, its listener is taken off the window").toHaveBeenCalledWith("resize", expect.any(Function));
    off.mockRestore();
    sized(290, 896, 512);
    window.dispatchEvent(new Event("resize"));
    expect(view.hasAttribute("data-pin"), "and it measures no more").toBe(false);
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.outerHTML;
    const s = createStrategist(root);
    s.play();
    vi.advanceTimersByTime(300);
    s.destroy();
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    s.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
