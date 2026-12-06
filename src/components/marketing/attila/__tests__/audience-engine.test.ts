/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AudiencePanel } from "../platform/panels/audience";
import { createAudience, HOLD, START, STEP, SWAP } from "../platform/panels/audience-engine";
import { BY_SHARE } from "../platform/panel-kit";

/* The engine runs on the panel's own server markup. Only the clock is faked (requestAnimationFrame), so the walk can be
   moved to an exact moment; everything it writes and reads is the real DOM. */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(AudiencePanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".vw")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const field = (k: string) => root.querySelector(`[data-f="${k}"]`)!.textContent;
const open = () => [...root.querySelectorAll(".vw-r")].findIndex((r) => r.classList.contains("on"));
const fading = () => root.querySelector(".vw-in")!.classList.contains("sw");
const tap = (name: string) => root.querySelectorAll<HTMLElement>(".vw-r")[BY_SHARE.findIndex((g) => g.name === name)]!.click();

describe("createAudience", () => {
  it("opens on Fast scrollers, the first of the groups gone by 0:03", () => {
    expect(START).toBe(4);
    expect(BY_SHARE[START]!.name).toBe("Fast scrollers");
    expect(BY_SHARE.map((g) => g.name)).toEqual(["Loyal followers", "Silent viewers", "Commenters", "Sharers", "Fast scrollers", "Savers", "Niche experts", "From other niches", "Searchers", "Shoppers"]);
    expect(field("name")).toBe("Fast scrollers");
    expect(field("n")).toBe("90 of 1,000 viewers");
    expect(field("last")).toBe("Gone by 0:03");
    expect(root.querySelector('[data-f="last"]')!.classList.contains("gone")).toBe(true);
  });

  it("changes nothing when made, then walks on to the next group by itself while it plays", () => {
    const server = root.innerHTML;
    const a = createAudience(root);
    expect(root.innerHTML).toBe(server);
    a.play();
    vi.advanceTimersByTime(STEP - 100);
    expect(open()).toBe(START);
    /* the row moves at once; the sheet fades out on the old group, then comes back on the new one */
    vi.advanceTimersByTime(200);
    expect(open()).toBe(START + 1);
    expect(fading()).toBe(true);
    expect(field("name")).toBe("Fast scrollers");
    vi.advanceTimersByTime(SWAP + 50);
    expect(fading()).toBe(false);
    expect(field("name")).toBe("Savers");
    expect(field("q")).toBe("“Saving this so I can copy the shopping list.”");
    vi.advanceTimersByTime(STEP);
    expect(field("name")).toBe("Niche experts");
    expect(field("last")).toBe("Gone by 0:17");
    expect(root.querySelector('[data-f="last"]')!.classList.contains("gone")).toBe(false);
    a.destroy();
  });

  it("draws the open group's viewers in ink on the strip of the 1,000", () => {
    const a = createAudience(root);
    const dots = (k: string) => (root.querySelector(`[data-f="${k}"]`)!.getAttribute("d")!.match(/M/g) ?? []).length;
    expect([dots("ink"), dots("pale")]).toEqual([90, 910]);
    tap("Loyal followers");
    expect([dots("ink"), dots("pale")]).toEqual([160, 840]);
    a.destroy();
  });

  it("opens a tapped group and holds it before walking on", () => {
    const a = createAudience(root);
    a.play();
    vi.advanceTimersByTime(1000);
    tap("Loyal followers");
    expect(open()).toBe(0);
    vi.advanceTimersByTime(SWAP + 50);
    expect(field("name")).toBe("Loyal followers");
    expect(field("last")).toBe("Stayed to the end");
    vi.advanceTimersByTime(STEP + 500);
    expect(field("name")).toBe("Loyal followers");
    vi.advanceTimersByTime(HOLD - STEP);
    expect(open()).toBe(1);
    a.destroy();
  });

  it("stops walking when paused, and opens a tap at once (no fade) while still", () => {
    const a = createAudience(root);
    a.play();
    vi.advanceTimersByTime(1000);
    a.pause();
    vi.advanceTimersByTime(STEP * 5);
    expect(field("name")).toBe("Fast scrollers");
    tap("Shoppers");
    expect(fading()).toBe(false);
    expect(field("name")).toBe("Shoppers");
    a.destroy();
  });

  it("holds Fast scrollers as its final frame", () => {
    const a = createAudience(root);
    a.play();
    vi.advanceTimersByTime(STEP * 3 + 100);
    expect(field("name")).not.toBe("Fast scrollers");
    a.finalFrame();
    expect(open()).toBe(START);
    expect(fading()).toBe(false);
    expect(field("name")).toBe("Fast scrollers");
    vi.advanceTimersByTime(STEP * 3);
    expect(field("name")).toBe("Fast scrollers");
    a.destroy();
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.innerHTML;
    const a = createAudience(root);
    a.play();
    vi.advanceTimersByTime(STEP + 100);
    tap("Commenters");
    a.destroy();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    tap("Loyal followers");
    a.play();
    expect(vi.getTimerCount()).toBe(0);
    expect(root.innerHTML).toBe(server);
  });
});
