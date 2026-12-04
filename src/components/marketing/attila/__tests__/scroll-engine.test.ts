/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ScrollPanel } from "../platform/panels/scroll";
import { createScroll, DUR, PASS, SAY } from "../platform/panels/scroll-engine";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(ScrollPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".dp")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const f = (k: string) => root.querySelector(`[data-f="${k}"]`)!.textContent;
const read = () => ({
  n: Number(f("n")!.replace(/,/g, "")),
  line: f("ns"),
  t: f("t"),
  say: `${f("at")} ${f("say")}`.trim(),
  left: [...root.querySelectorAll(".dp-r .s.out")].map((s) => s.textContent),
  hot: [...root.querySelectorAll('[data-f="hot"]')].reduce((n, p) => n + (p.getAttribute("d")!.match(/M/g) ?? []).length, 0),
  dim: root.querySelector<HTMLElement>(".dp-rows")!.style.opacity,
});
const LAST = "460 watched to the end. To keep the first four groups, show the food before you say hello.";

describe("the second they scroll", () => {
  it("says what happens, from the sample: who is gone at each second, and the brief's last line", () => {
    expect(SAY).toEqual([
      [0, "", "Everyone is watching."],
      [3, "0:03", "Fast scrollers, Savers, From other niches and Searchers are gone."],
      [7, "0:07", "Sharers have left."],
      [17, "0:17", "Niche experts have left."],
      [28.6, "0:29", LAST],
    ]);
    expect(root.getAttribute("aria-label")).toBe(
      "Nia’s 29-second video playing to her 1,000 viewers in ten groups. Four groups are gone by 0:03, Sharers by 0:07, Niche experts by 0:17. 460 watch to the end.",
    );
  });

  it("is served at its last frame: 460 watched to the end", () => {
    expect(read()).toEqual({
      n: 460,
      line: "of 1,000 watched to the end",
      t: "0:29",
      say: `0:29 ${LAST}`,
      left: ["Left by 0:07", "Left by 0:03", "Left by 0:03", "Left by 0:17", "Left by 0:03", "Left by 0:03"],
      hot: 0,
      dim: "",
    });
  });

  it("waits at the start once made: everyone is watching", () => {
    const s = createScroll(root);
    expect(read()).toMatchObject({ n: 1000, line: "of 1,000 still watching", t: "0:00", say: "Everyone is watching.", left: [], hot: 0 });
    s.destroy();
  });

  it("plays the video's 29 seconds in 11, holds the end for 3, then starts again", () => {
    const s = createScroll(root);
    s.play();
    /* just past 0:03: the four groups are gone, their last viewers still coral */
    vi.advanceTimersByTime(4000);
    const early = read();
    expect(early.left).toEqual(["Left by 0:03", "Left by 0:03", "Left by 0:03", "Left by 0:03"]);
    expect(early.n).toBeGreaterThan(600);
    expect(early.n).toBeLessThan(700);
    expect(early.say).toBe("0:03 Fast scrollers, Savers, From other niches and Searchers are gone.");
    expect(early.hot).toBeGreaterThan(0);
    /* the end of the pass */
    vi.advanceTimersByTime(DUR + 200 - 4000);
    expect(read()).toMatchObject({ n: 460, line: "of 1,000 watched to the end", t: "0:29", say: `0:29 ${LAST}`, hot: 0, dim: "" });
    /* the last quarter second of the hold dims the rows; then the next pass starts from everyone */
    vi.advanceTimersByTime(PASS - 150 - (DUR + 200));
    expect(read().dim).toBe("0.2");
    vi.advanceTimersByTime(300);
    expect(read()).toMatchObject({ n: 1000, say: "Everyone is watching.", dim: "" });
    s.destroy();
  });

  it("plays the clip with each pass, and holds still when paused", () => {
    const s = createScroll(root);
    expect(root.querySelector("video")).toBeNull();
    s.play();
    vi.advanceTimersByTime(100);
    const v = root.querySelector<HTMLVideoElement>(".dp-vid video")!;
    expect(v.getAttribute("src")).toBe("/landing/creator.mp4");
    expect(v.muted).toBe(true);
    vi.advanceTimersByTime(3000);
    s.pause();
    const held = read();
    vi.advanceTimersByTime(5000);
    expect(read()).toEqual(held);
    s.destroy();
  });

  it("holds 460 as its final frame, without the clip", () => {
    const s = createScroll(root);
    s.play();
    vi.advanceTimersByTime(3000);
    s.finalFrame();
    expect(read()).toMatchObject({ n: 460, say: `0:29 ${LAST}`, dim: "" });
    expect(root.querySelector("video")).toBeNull();
    s.destroy();
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.innerHTML;
    const s = createScroll(root);
    s.play();
    vi.advanceTimersByTime(PASS - 100);
    s.destroy();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    s.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
