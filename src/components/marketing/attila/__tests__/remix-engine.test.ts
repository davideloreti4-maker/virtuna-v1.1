/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RemixPanel } from "../platform/panels/remix";
import { ASK, ASK2, createRemix, LOOP } from "../platform/panels/remix-engine";
import { SAMPLE } from "../sample";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(RemixPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".ch")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

/* what lp-check reads off the prototype's chat */
const chat = () => {
  const on = (k: string) => root.querySelector(`.ch-in[data-k="${k}"]`)!.classList.contains("on");
  const tx = root.querySelector(".ch-tx")!;
  return {
    typed: tx.classList.contains("ch-empty") ? "" : tx.textContent,
    send: root.querySelector(".ch-send")!.classList.contains("on"),
    u1: on("u1"),
    m1: on("m1"),
    u2: on("u2"),
    m2: on("m2"),
    u3: on("u3"),
    m3: on("m3"),
    beats: [...root.querySelectorAll(".ch-rx .ch-st.on .ch-bt")].map((b) => b.textContent!.replace(/^\d/, "")).join(),
    go: root.querySelector(".ch-rx .ch-st:last-child.on .ch-go") !== null,
    pressed: root.querySelector(".ch-go")!.classList.contains("on"),
    lines: root.querySelectorAll(".ch-sc .ch-st.on .ch-sl").length,
    sims: [...root.querySelectorAll(".ch-st.on .ch-sim")].map((n) => n.textContent).join(),
    hooks: [...root.querySelectorAll(".ch-hk .ch-st.on .ch-g b")].map((b) => b.textContent).join(),
    fade: root.querySelector(".ch-col")!.classList.contains("fade"),
  };
};
const ALL_HOOKS = SAMPLE.hooks.map((h) => h.score).join();

describe("make it yours: the chat types itself", () => {
  it("asks for the remix of the first proven video, then for five hooks", () => {
    expect(ASK).toBe("Remix this for me: “I fed four people for a week on $40. Here is every receipt.”");
    expect(ASK2).toBe("Give me 5 hooks for it");
  });

  it("is served finished (the whole exchange, the five scores), and waits at the start once made", () => {
    expect(chat()).toMatchObject({ typed: "", u1: true, m3: true, lines: 5, hooks: ALL_HOOKS, fade: false });
    const r = createRemix(root);
    /* only the seed is left: "Find proven meal prep videos" and the three proven videos */
    expect(chat()).toMatchObject({ typed: "", send: false, u1: false, m1: false, u3: false, m3: false, beats: "", lines: 0, hooks: "" });
    expect(root.querySelectorAll('.ch-in.on').length).toBe(2);
    r.destroy();
  });

  it("plays the exchange: types the ask, gives the hook and four beats, scripts it, then five scored hooks", () => {
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(1300);
    const c1 = chat();
    expect(c1.typed.length).toBeGreaterThan(3);
    expect(ASK.startsWith(c1.typed)).toBe(true);
    expect(c1.u1).toBe(false);
    vi.advanceTimersByTime(1800); // 3.1 s: the ask is typed out, sent
    expect(chat()).toMatchObject({ typed: ASK, send: true });
    vi.advanceTimersByTime(4400); // 7.5 s
    expect(chat()).toMatchObject({ typed: "", u1: true, m1: true, beats: "The receipt,The $40 rule,One shop,Five dinners", go: true, pressed: true, u2: false });
    vi.advanceTimersByTime(3500); // 11 s
    const c2 = chat();
    expect(c2).toMatchObject({ u2: true, m2: true, lines: 5, pressed: false, u3: false });
    expect(c2.sims).toBe("Simulate the opening");
    vi.advanceTimersByTime(1200); // 12.2 s: the second ask, typed out and sent
    expect(chat()).toMatchObject({ typed: ASK2, send: true });
    vi.advanceTimersByTime(1600); // 13.8 s: the first score counts up
    const c3 = chat();
    expect(c3).toMatchObject({ u3: true, m3: true });
    const first = Number(c3.hooks.split(",")[0]);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(SAMPLE.hooks[0]!.score);
    vi.advanceTimersByTime(3000); // 16.8 s: all five, counted up
    expect(chat()).toMatchObject({ hooks: ALL_HOOKS, fade: false });
    vi.advanceTimersByTime(4600); // 21.4 s: the thread fades
    expect(chat().fade).toBe(true);
    vi.advanceTimersByTime(LOOP - 21400 + 300); // and starts again
    expect(chat()).toMatchObject({ fade: false, u1: false, hooks: "" });
    r.destroy();
  });

  it("holds where it is when paused, and starts from the top when played again", () => {
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(8000);
    r.pause();
    const held = chat();
    vi.advanceTimersByTime(6000);
    expect(chat()).toEqual(held);
    r.play();
    vi.advanceTimersByTime(500);
    expect(chat()).toMatchObject({ u1: false, m1: false, lines: 0 });
    r.destroy();
  });

  it("holds the finished conversation as its final frame", () => {
    const server = root.innerHTML;
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(5000);
    r.finalFrame();
    expect(chat()).toMatchObject({ typed: "", send: false, u1: true, m3: true, lines: 5, hooks: ALL_HOOKS, fade: false, pressed: false });
    vi.advanceTimersByTime(5000);
    expect(chat().hooks).toBe(ALL_HOOKS);
    r.destroy();
    expect(root.innerHTML).toBe(server);
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.innerHTML;
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(13800);
    r.destroy();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    r.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
