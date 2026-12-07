/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { contrastBold, RESTING_BOLD } from "@/lib/brain/cortex-sim";

vi.mock("@/components/audience-lens/CortexCanvas", () => ({ default: () => null })); // WebGL is a browser boundary
import { BrainPanel } from "../platform/panels/brain";
import { boldAt } from "../platform/panels/brain-bold";
import { BRAIN_AT, createBrain, momentLine, PASS, PLAY, quarter, SIGNALS } from "../platform/panels/brain-engine";
import { warp } from "../platform/panels/scroll-engine";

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

const text = (sel: string) => root.querySelector(sel)!.textContent;
const read = () => ({
  moving: root.hasAttribute("data-moving"),
  moment: text('[data-f="moment"]'),
  corner: text('[data-f="at"]'),
  rows: [...root.querySelectorAll(".ax-sr em")].map((e) => e.textContent).join(),
  heat: Number(root.querySelector<HTMLElement>(".br-fb")!.style.getPropertyValue("--heat")),
  player: `${text('[data-cp] [data-f="read"]')} / ${text('[data-cp] [data-f="end"]')}`,
});
const AT7 = { moving: true, moment: "At 0:07 · the dashed line is at rest", corner: "At 0:07", rows: "above rest,above rest,above rest,below rest", heat: 1, player: "55% · 0:12 / 550" };

describe("what holds attention: the app's Brain panel, second by second", () => {
  it("reads the sample: focus at its highest at 0:07, the app's four signals in the app's order", () => {
    expect(BRAIN_AT).toBe(7);
    expect(SIGNALS.map((s) => s.name)).toEqual(["Eyes", "Focus", "Feeling", "Wandering"]);
  });

  it("is served stopped at 0:07, and changes nothing when made", () => {
    expect(read()).toEqual(AT7);
    const server = root.innerHTML;
    const b = createBrain(root);
    expect(root.innerHTML).toBe(server);
    b.destroy();
  });

  it("draws the app's panel and none of the invented parts", () => {
    /* the brain's card (its moment at the corner, calm to active), the signals' card, the caption under both */
    expect(text(".ax-leg")).toBe("calmactive");
    expect([...root.querySelectorAll(".ax-sr")].map((r) => r.querySelector("p")!.textContent)).toEqual([
      "Eyeswhat there is to look at",
      "Focushow closely they follow",
      "Feelinghow much it moves them",
      "Wanderinghow far the mind drifts",
    ]);
    expect(text(".ax-br + .ax-cap")).toBe("A model of attention, not a scan.");
    expect([...root.querySelectorAll(".ax-tabs3 span")].find((t) => t.classList.contains("on"))!.textContent).toBe("Brain");
    /* gone: the one-line readings, the video's thumbnail and its progress bar, the clip */
    expect(root.querySelector(".br-read, .br-vid, .br-bar, .br-head, video")).toBeNull();
    expect(root.textContent).not.toMatch(/Focus is at its|minds start to drift|is named|watch to the end\./);
  });

  it("plays from 0:00: the line over the rows, the corner, the rows and the small player move; at the end the page rests at 0:29", () => {
    const seen: number[] = [];
    const b = createBrain(root, (t) => seen.push(t));
    b.play();
    vi.advanceTimersByTime(2000);
    const T = quarter(warp(2000 / PLAY));
    expect(read()).toMatchObject({ moving: true, moment: momentLine(T), rows: "at rest,below rest,above rest,above rest" });
    expect(read().corner).toBe(read().moment.split(" · ")[0]);
    /* every row's parts move by transform */
    for (const el of root.querySelectorAll<HTMLElement>('.ax-sr [data-f="win"], .ax-sr [data-f="mk"], .ax-sr [data-f="dot"]')) expect(el.style.transform).toMatch(/^translate/);
    /* the end of the pass: the app at rest, the rows read at the clip's end, no moment marked */
    vi.advanceTimersByTime(PLAY - 2000 + 300);
    expect(read()).toMatchObject({ moving: false, moment: "At 0:29 · the dashed line is at rest", corner: "", player: "46% · 0:29 / 460" });
    /* the canvas is handed the second at most about four times a second, on quarter seconds, from 0:00 */
    expect(seen[0]).toBe(0);
    expect(seen.length).toBeLessThanOrEqual(Math.ceil(PLAY / 250) + 2);
    expect(seen.every((t) => t * 4 === Math.round(t * 4))).toBe(true);
    expect(seen.at(-1)).toBe(29);
    /* and starts again */
    vi.advanceTimersByTime(PASS - PLAY);
    expect(read()).toMatchObject({ moving: true, moment: "At 0:00 · the dashed line is at rest" });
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
    const held = read();
    vi.advanceTimersByTime(4000);
    expect(read()).toEqual(held);
    b.destroy();
  });

  it("holds 0:07 as its final frame", () => {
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
    const server = root.outerHTML;
    const b = createBrain(root);
    b.play();
    vi.advanceTimersByTime(3300);
    b.destroy();
    expect(root.outerHTML).toBe(server);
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
