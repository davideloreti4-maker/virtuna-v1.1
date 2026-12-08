/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HOOKS_ASK, SCRIPT_ASK } from "../platform/panels/chat";
import { ROW_MS } from "../platform/panels/pack-engine";
import { RemixPanel } from "../platform/panels/remix";
import { AT, createRemix, END, LINK } from "../platform/panels/remix-engine";
import { SAMPLE } from "../sample";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(RemixPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".ax-screen")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const part = (k: string) => root.querySelector<HTMLElement>(`.ax-part[data-k="${k}"]`)!;
const shown = () => [...root.querySelectorAll(".ax-part.in")].map((p) => p.getAttribute("data-k"));
const landed = () => [...root.querySelectorAll(".ax-part.on")].map((p) => p.getAttribute("data-k"));
const tails = () => [...root.querySelectorAll<HTMLElement>(".ax-tail")].filter((t) => !t.hidden).map((t) => t.closest(".ax-part")!.getAttribute("data-k"));
const pack = () => ({
  state: root.querySelector(".ax-pack")!.getAttribute("data-hk"),
  rows: [...root.querySelectorAll(".ax-row")].map((r) => r.getAttribute("data-g")),
  nums: [...root.querySelectorAll(".ax-row .ax-g-n")].map((n) => Number(n.textContent)),
  of: root.querySelector(".ax-prog span")!.textContent,
});
const pressed = () => [...root.querySelectorAll(".press")].map((el) => el.textContent);
const SCORES = SAMPLE.hooks.map((h) => h.score);

describe("make it yours: one exchange in the app's chat", () => {
  it("is served at its end: her link, the remix, the script, five hooks tested", () => {
    expect(shown()).toEqual(["u0", "m1", "u1", "m2", "u2", "m3"]);
    expect(landed()).toEqual(shown());
    expect(tails()).toEqual(["m3"]); // the chips and the mark stand under the latest answer only
    expect(pack()).toMatchObject({ state: "scored", rows: Array(5).fill("done"), nums: SCORES });
    expect([part("u0"), part("u1"), part("u2")].map((p) => p.textContent)).toEqual([LINK, SCRIPT_ASK, HOOKS_ASK]);
  });

  it("says Test where the app does (owner 2026-12-08): no Simulate on a text test, drawn or read", () => {
    expect(root.textContent).not.toMatch(/simulat/i);
    expect(root.getAttribute("aria-label")).toBe(
      "A chat in the app: Nia remixes a video that got ten times its creator’s average views. She gets her own hook and the format in four steps, then the script, then five hooks. She tests all five on her viewers: 64, 52, 41, 38 and 33 out of 100 would stop to watch.",
    );
    expect(root.getAttribute("aria-label")).not.toMatch(/simulat/i);
  });

  it("starts the way the app does: the proven video's link as her turn, never a typed ask", () => {
    expect(LINK).toBe("https://www.tiktok.com/@tenbuck-kitchen/video/7441093355829");
    expect(root.textContent).not.toMatch(/Remix this for me|Find proven meal prep videos|Give me 5 hooks/);
  });

  it("draws the remix card as the app does: the source, HER hook as the headline, the slot, the steps, the button", () => {
    const card = part("m1").querySelector(".ax-rx")!;
    expect(card.querySelector(".ax-src")!.textContent).toBe("@tenbuck-kitchen10× their average · 154K views");
    expect(card.querySelector(".ax-hl")!.textContent).toBe(`“${SAMPLE.remix.hook}”`);
    expect(card.querySelector(".ax-hl")!.textContent).not.toContain(SAMPLE.remix.source);
    expect(card.querySelector(".ax-slot")!.textContent).toBe("Test the hook");
    expect(card.querySelector(".ax-slot")!.getAttribute("data-g")).toBe("empty");
    expect([...card.querySelectorAll(".ax-steps li")].map((li) => li.textContent)).toEqual(SAMPLE.remix.steps.map((s, i) => `${i + 1}${s}`));
    expect(card.querySelector(".ax-go")!.textContent).toBe("Script it");
    expect(card.querySelector(".ax-quiet")!.textContent).toBe("How to film it");
  });

  it("draws the script card as the app does: its length, Copy, every beat under its name, the slot, the buttons", () => {
    const card = part("m2").querySelector(".ax-sc")!;
    expect(card.querySelector(".ax-ch")!.textContent).toBe("Script1:00");
    expect(card.querySelectorAll(".ax-ch .ax-ib")).toHaveLength(2); // Copy, Save
    expect([...card.querySelectorAll(".ax-beat")].map((b) => `${b.querySelector("span")!.textContent} ${b.querySelector(".ax-bn")!.textContent}`)).toEqual([
      "0:00 Hook",
      "0:03 Setup",
      "0:15 Turn",
      "0:40 Payoff",
      "0:50 Call to action",
    ]);
    expect(card.querySelector(".ax-beat .ax-bx")!.textContent).toBe(SAMPLE.remix.hook);
    expect(card.querySelector(".ax-slot")!.textContent).toBe("Test the opening");
    expect(card.querySelector(".ax-pri")!.textContent).toBe("Add your take");
    expect(card.querySelector(".ax-quiet")!.textContent).toBe("How to film it");
  });

  it("draws the hook pack's three states in one card, and the field as a chat's", () => {
    const card = part("m3");
    expect([...card.querySelectorAll(".ax-ch [data-on]")].map((n) => `${n.getAttribute("data-on")}: ${n.textContent}`)).toEqual([
      "unscored: 5 hooks",
      "running scored: Would stop to watch",
      "scored: out of 100",
    ]);
    expect(card.querySelectorAll(".ax-best")).toHaveLength(1);
    expect(card.querySelector(".ax-row .ax-best")!.textContent).toBe("Best");
    expect([...card.querySelectorAll(".ax-pri")].map((p) => p.textContent)).toEqual(["Test all 5 on your audience", "Script the best"]);
    expect([...card.querySelectorAll(".ax-line span")].map((n) => n.textContent)).toEqual([`Attila would post hook 1. ${SAMPLE.pick}`, "Hook 1 leads by 12 points."]);
    expect(root.querySelector(".ax-field p")!.textContent).toBe("Reply…");
    expect(root.querySelector(".ax-bar2")!.textContent).toBe(`SkillsAudience: ${SAMPLE.creator.handle}`);
    /* gone: the name above an answer, the row of skill chips under the field, the old words */
    expect(root.querySelector(".ch-m, .amk, .ch-sk")).toBeNull();
    expect(root.textContent).not.toMatch(/Message Attila|of every 100 viewers|usual/);
  });

  it("waits at the start once made: her link, nothing answered, the hooks not tested", () => {
    const r = createRemix(root);
    expect(shown()).toEqual(["u0"]);
    expect(pack()).toMatchObject({ state: "unscored", rows: Array(5).fill("empty") });
    r.destroy();
  });

  it("plays the exchange: each answer after its ask, a press before each ask", () => {
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(AT.remix + 100);
    expect(shown()).toEqual(["u0", "m1"]);
    expect(landed()).toEqual(["u0", "m1"]);
    expect(tails()).toEqual(["m1"]);
    vi.advanceTimersByTime(AT.script - AT.remix - 200);
    expect(pressed()).toEqual(["Script it"]);
    vi.advanceTimersByTime(200);
    expect(shown()).toEqual(["u0", "m1", "u1"]);
    expect(pressed()).toEqual([]);
    expect(tails()).toEqual([]); // her turn is the latest part now
    vi.advanceTimersByTime(AT.scriptCard - AT.script);
    expect(tails()).toEqual(["m2"]);
    vi.advanceTimersByTime(AT.hooksAsk - AT.scriptCard - 100);
    expect(pressed()).toEqual(["Hooks for this"]);
    vi.advanceTimersByTime(AT.hooksCard - AT.hooksAsk + 200);
    expect(shown()).toEqual(["u0", "m1", "u1", "m2", "u2", "m3"]);
    r.destroy();
  });

  it("lands the hooks NOT tested, and scores nothing until Test all 5 on your audience is pressed", () => {
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(AT.hooksCard + 100);
    expect(pack()).toMatchObject({ state: "unscored", rows: Array(5).fill("empty"), nums: [0, 0, 0, 0, 0] });
    /* for as long as the button is not pressed, no gauge fills */
    vi.advanceTimersByTime(AT.all - AT.hooksCard - 400);
    expect(pack()).toMatchObject({ state: "unscored", rows: Array(5).fill("empty") });
    vi.advanceTimersByTime(200);
    expect(pressed()).toEqual(["Test all 5 on your audience"]);
    expect(pack().state).toBe("unscored");
    r.destroy();
  });

  it("tests them one after another once it is pressed, then holds the measured card", () => {
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(AT.all + 100);
    expect(pack()).toMatchObject({ state: "running", rows: ["running", "waiting", "waiting", "waiting", "waiting"], of: "Testing 1 of 5" });
    vi.advanceTimersByTime(ROW_MS + 200);
    const mid = pack();
    expect(mid).toMatchObject({ state: "running", rows: ["done", "running", "waiting", "waiting", "waiting"], of: "Testing 2 of 5" });
    expect(mid.nums[0]).toBeGreaterThan(0); // the landing score counts up from 0
    expect(mid.nums[0]).toBeLessThan(SCORES[0]!);
    vi.advanceTimersByTime(END - AT.all - ROW_MS - 300 + 100);
    expect(pack()).toMatchObject({ state: "scored", rows: Array(5).fill("done"), nums: SCORES });
    expect(tails()).toEqual(["m3"]);
    /* it holds: the clock has stopped */
    expect(vi.getTimerCount()).toBe(0);
    r.destroy();
  });

  it("holds the frame when paused, starts again from the top when played, and jumps to the end as its final frame", () => {
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(AT.scriptCard + 300);
    r.pause();
    const held = shown();
    vi.advanceTimersByTime(8000);
    expect(shown()).toEqual(held);
    r.play();
    expect(shown()).toEqual(["u0"]);
    r.finalFrame();
    expect(shown()).toHaveLength(6);
    expect(pack()).toMatchObject({ state: "scored", nums: SCORES });
    expect(vi.getTimerCount()).toBe(0);
    r.destroy();
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.outerHTML;
    const r = createRemix(root);
    r.play();
    vi.advanceTimersByTime(AT.all + ROW_MS * 2 + 50);
    r.destroy();
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    r.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
