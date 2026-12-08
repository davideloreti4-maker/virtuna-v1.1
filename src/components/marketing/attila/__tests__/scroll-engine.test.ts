/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CLIP, IN_APP_ORDER } from "../platform/panel-kit";
import { ScrollPanel } from "../platform/panels/scroll";
import { createScroll, DUR, PASS, warp } from "../platform/panels/scroll-engine";

/* The engine runs on the panel's own server markup, with only the clock faked (requestAnimationFrame). */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(ScrollPanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".ax-res")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const text = (sel: string) => root.querySelector(sel)!.textContent;
const read = () => ({
  moving: root.hasAttribute("data-moving"),
  end: text('[data-cp] [data-f="end"]'),
  readout: text('[data-cp] [data-f="read"]'),
  centre: `${text('.ax-rc [data-f="pct"]')}% ${text('.ax-rc [data-f="lbl"]')}`,
  h2: text('[data-f="h2"]'),
  frame: [...root.querySelectorAll(".ax-cpt img")].findIndex((i) => i.classList.contains("on")),
  out: [...root.querySelectorAll("[data-wedge].out")].map((g) => g.getAttribute("data-wedge")),
  rows: Object.fromEntries([...root.querySelectorAll("[data-group]")].map((li) => [li.getAttribute("data-group"), `${li.getAttribute("data-look")}: ${li.lastElementChild!.textContent}`])),
});
/** ms into a pass at which the video is at second T */
const when = (T: number) => (T <= 3.3 ? (T / 3.3) * 0.36 : 0.36 + ((T - 3.3) / (CLIP - 3.3)) * 0.64) * DUR;
const FIRST = ["Savers", "Fast scrollers", "Searchers", "From other niches"];

describe("the second they scroll: her video's result in the app, playing", () => {
  it("is served at rest, as the app's page stands when the video has ended", () => {
    const s = read();
    expect(s).toMatchObject({ moving: false, end: "460", centre: "46% stayed", h2: "Stayed", frame: 0 });
    expect(s.out.sort()).toEqual([...FIRST, "Sharers", "Niche experts"].sort());
    for (const name of FIRST) expect(s.rows[name]).toBe("coral: Left by 0:03");
    expect(s.rows.Sharers).toBe("left: Left by 0:07");
    expect(s.rows["Niche experts"]).toBe("left: Left by 0:17");
    expect(s.rows.Shoppers).toBe("watching: To the end");
    expect(root.textContent).toContain("One simulated viewer per group.");
  });

  it("draws the app's parts and none of the invented ones", () => {
    /* the small player, the switch with Audience chosen, the ring with a wedge per group, the two lists */
    expect(root.querySelector("[data-cp] .ax-plot svg")).not.toBeNull();
    /* the app's switch (result/panel-switch.tsx): Audience first and chosen, then Engagement; no Brain (folded into
       Engagement, owner 2026-12-07) */
    expect([...root.querySelectorAll(".ax-tabs span")].map((t) => `${t.textContent}${t.classList.contains("on") ? "*" : ""}`)).toEqual(["Audience*", "Engagement"]);
    expect(root.querySelectorAll("[data-wedge]")).toHaveLength(10);
    expect([...root.querySelectorAll(".ax-rowsc .ax-rh")].map((h) => h.textContent)).toEqual(["Left", "Stayed"]);
    /* labels inside a drawing of the app are not headings of the page */
    expect(root.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull();
    /* coral is drawn only for the groups gone in the scene the sentence names */
    expect([...root.querySelectorAll(".ax-wg.coral")].map((p) => p.parentElement!.getAttribute("data-wedge")).sort()).toEqual([...FIRST].sort());
    /* gone: the rows of dot blocks, the progress bar, the line of advice, the clip itself */
    expect(root.querySelector(".dp-r, .dp-bar, .dp-say, video")).toBeNull();
    expect(root.textContent).not.toMatch(/show the food|say hello|To keep/);
  });

  it("waits at the start once made: everyone watching", () => {
    const d = createScroll(root);
    const s = read();
    expect(s).toMatchObject({ moving: true, end: "1,000", readout: "100% · 0:02", centre: "100% watching · 0:02", h2: "Watching", out: [] });
    expect(Object.values(s.rows).every((r) => r === "watching: Watching")).toBe(true);
    d.destroy();
  });

  it("plays: a group's wedge empties and its row turns when the scene it leaves in ends", () => {
    const d = createScroll(root);
    d.play();
    /* 0:02.5, inside the named scene: nobody has left, the count already follows the line down */
    vi.advanceTimersByTime(when(2.5) + 20);
    let s = read();
    expect(s.out).toEqual([]);
    expect(Number(s.end.replace(",", ""))).toBeGreaterThan(670);
    expect(Number(s.end.replace(",", ""))).toBeLessThan(1000);
    expect(s).toMatchObject({ readout: "67% · 0:03", centre: "67% watching · 0:03", frame: 1 });
    /* just past 0:03: the four are gone, coral, and only they */
    vi.advanceTimersByTime(when(3.2) - when(2.5));
    s = read();
    expect(s.out.sort()).toEqual([...FIRST].sort());
    for (const name of FIRST) expect(s.rows[name]).toBe("coral: Left by 0:03");
    expect(s.rows.Sharers).toBe("watching: Watching");
    expect(s).toMatchObject({ readout: "55% · 0:07", h2: "Watching", frame: 2 });
    /* past 0:07 Sharers are gone, and not in coral: their scene is not the one the sentence names */
    vi.advanceTimersByTime(when(8) - when(3.2));
    s = read();
    expect(s.rows.Sharers).toBe("left: Left by 0:07");
    expect(s.end).toBe("550");
    d.destroy();
  });

  it("moves the playhead by transform only, along the line", () => {
    const d = createScroll(root);
    d.play();
    vi.advanceTimersByTime(when(14.5) + 20);
    const ph = root.querySelector<HTMLElement>('[data-f="ph"]')!;
    const share = Number(/translateX\(([\d.]+)%\)/.exec(ph.style.transform)![1]);
    expect(share).toBeGreaterThan(48);
    expect(share).toBeLessThan(52);
    expect(ph.style.left).toBe("");
    d.destroy();
  });

  it("rests at the end for the remainder of the pass, then plays again", () => {
    const d = createScroll(root);
    d.play();
    vi.advanceTimersByTime(DUR + 100);
    expect(read()).toMatchObject({ moving: false, end: "460", centre: "46% stayed", h2: "Stayed", frame: 0 });
    vi.advanceTimersByTime(PASS - DUR + 200);
    expect(read()).toMatchObject({ moving: true, h2: "Watching" });
    expect(read().out).toEqual([]);
    d.destroy();
  });

  it("holds the frame when paused, and shows the page at rest as its final frame", () => {
    const d = createScroll(root);
    d.play();
    vi.advanceTimersByTime(when(5));
    d.pause();
    const held = read();
    vi.advanceTimersByTime(5000);
    expect(read()).toEqual(held);
    d.finalFrame();
    expect(read()).toMatchObject({ moving: false, end: "460", centre: "46% stayed" });
    d.destroy();
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.outerHTML;
    const d = createScroll(root);
    d.play();
    vi.advanceTimersByTime(when(9));
    d.destroy();
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    d.play();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("warps time so the first three seconds, the story, take a third of the pass", () => {
    expect(warp(0)).toBe(0);
    expect(warp(0.36)).toBeCloseTo(3.3, 6);
    expect(warp(1)).toBeCloseTo(CLIP, 6);
    expect(IN_APP_ORDER).toHaveLength(10);
  });
});
