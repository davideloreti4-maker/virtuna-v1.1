/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { contrastBold, RESTING_BOLD } from "@/lib/brain/cortex-sim";

vi.mock("@/components/audience-lens/CortexCanvas", () => ({ default: () => null })); // WebGL is a browser boundary
import { BrainPanel } from "../platform/panels/brain";
import { boldAt } from "../platform/panels/brain-bold";
import { BRAIN_AT, createBrain, PASS, PLAY, READ, SIGNALS } from "../platform/panels/brain-engine";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(BrainPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".br")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const read = () => ({
  t: root.querySelector('[data-f="t"]')!.textContent,
  read: root.querySelector('[data-f="read"]')!.textContent,
  fading: root.querySelector('[data-f="read"]')!.classList.contains("sw"),
  rows: [...root.querySelectorAll(".br-row em")].map((e) => e.textContent).join(),
  heat: Number(root.querySelector<HTMLElement>(".br-fb")!.style.getPropertyValue("--heat")),
  vid: root.querySelector<HTMLVideoElement>(".br-vid video"),
});
const AT7 = { t: "0:07", read: "Focus is at its highest.", fading: false, rows: "above rest,above rest,above rest,below rest", heat: 1, vid: null };

describe("what holds attention: four signals, second by second", () => {
  it("reads the sample: focus at its highest at 0:07, a third gone by 0:03, 460 to the end", () => {
    expect(BRAIN_AT).toBe(7);
    expect(SIGNALS.map((s) => s.name)).toEqual(["Eyes", "Focus", "Feeling", "Wandering"]);
    expect(READ[1]).toEqual([2.4, "A third leave by 0:03, while their minds drift."]);
    expect(READ.at(-1)).toEqual([26.5, "460 watch to the end."]);
  });

  it("is served at 0:07, and changes nothing when made", () => {
    expect(read()).toEqual(AT7);
    const server = root.innerHTML;
    const b = createBrain(root);
    expect(root.innerHTML).toBe(server);
    b.destroy();
  });

  it("plays from 0:00: the clock, the reading (with its fade), the rows and the clip move; the end holds at 0:29", () => {
    const seen: number[] = [];
    const b = createBrain(root, (t) => seen.push(t));
    b.play();
    vi.advanceTimersByTime(2000);
    expect(read()).toMatchObject({ t: "0:01", read: "She says hello. Their minds start to drift.", rows: "at rest,below rest,above rest,above rest" });
    const v = read().vid!;
    expect(v.getAttribute("src")).toBe("/landing/creator.mp4");
    expect(v.muted).toBe(true);
    expect(v.playbackRate).toBe(0.75);
    /* 0:02.4: the reading fades out, then comes back on the next sentence */
    vi.advanceTimersByTime(1250);
    expect(read()).toMatchObject({ read: "She says hello. Their minds start to drift.", fading: true });
    vi.advanceTimersByTime(250);
    expect(read()).toMatchObject({ t: "0:02", read: "A third leave by 0:03, while their minds drift.", fading: false });
    /* the end of the pass */
    vi.advanceTimersByTime(PLAY - 3500 + 300);
    expect(read()).toMatchObject({ t: "0:29", read: "460 watch to the end.", fading: false });
    expect(read().vid!.paused).toBe(true);
    /* the canvas is handed the second at most about four times a second, on quarter seconds, from 0:00 */
    expect(seen[0]).toBe(0);
    expect(seen.length).toBeLessThanOrEqual(Math.ceil(PLAY / 250) + 2);
    expect(seen.every((t) => t * 4 === Math.round(t * 4))).toBe(true);
    expect(seen.at(-1)).toBe(29);
    /* and starts again */
    vi.advanceTimersByTime(PASS - PLAY);
    expect(read().t).toBe("0:00");
    b.destroy();
  });

  it("walks the lit picture toward the four signals (the still, before the 3D brain draws)", () => {
    const b = createBrain(root);
    b.play();
    vi.advanceTimersByTime(1500);
    /* at the start only wandering runs above rest, and it counts fully: the picture is far from its 0:07 heat */
    expect(read().heat).toBeLessThan(0.5);
    b.destroy();
  });

  it("holds the frame when paused", () => {
    const b = createBrain(root);
    b.play();
    vi.advanceTimersByTime(5000);
    b.pause();
    const held = { ...read(), vid: null };
    vi.advanceTimersByTime(4000);
    expect({ ...read(), vid: null }).toEqual(held);
    expect(read().vid!.paused).toBe(true);
    b.destroy();
  });

  it("holds 0:07 as its final frame, without the clip", () => {
    const seen: number[] = [];
    const b = createBrain(root, (t) => seen.push(t));
    b.play();
    vi.advanceTimersByTime(4000);
    b.finalFrame();
    expect(read()).toEqual(AT7);
    expect(seen.at(-1)).toBe(BRAIN_AT);
    b.destroy();
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.innerHTML;
    const b = createBrain(root);
    b.play();
    vi.advanceTimersByTime(3300); // mid-fade
    b.destroy();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    b.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the 3D brain is driven by the same four signals", () => {
  it("paints each signal on its systems: eyes on visual, focus on attention and control, feeling on limbic and salience, wandering on default mode", () => {
    const c = contrastBold(boldAt(BRAIN_AT));
    const [eyes, focus, feeling, wandering] = SIGNALS.map((s) => s.at(BRAIN_AT));
    expect(c.visual).toBeCloseTo(eyes!, 6);
    expect(c.dorsal_attention).toBeCloseTo(focus!, 6);
    expect(c.control).toBeCloseTo(focus!, 6);
    expect(c.limbic).toBeCloseTo(feeling!, 6);
    expect(c.salience).toBeCloseTo(feeling!, 6);
    expect(c.default).toBeCloseTo(wandering!, 6);
    expect(c.somatomotor).toBeCloseTo(0, 6);
    /* wandering is below rest at 0:07: the default-mode system runs under its resting level */
    expect(boldAt(BRAIN_AT).default).toBeLessThan(RESTING_BOLD.default);
  });
  it("stays a level the canvas can take (0 to 1) at every quarter second", () => {
    for (let t = 0; t <= 29; t += 0.25) for (const v of Object.values(boldAt(t))) expect(v >= 0 && v <= 1).toBe(true);
  });
});
