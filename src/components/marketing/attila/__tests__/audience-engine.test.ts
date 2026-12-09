/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BY_SHARE } from "../platform/panel-kit";
import { AudienceScreen } from "../platform/panels/audience";
import { createViewers, ROWS_FIRST, VIEWERS, viewersAt } from "../platform/panels/audience-engine";

/* The engine runs on the screen's own markup, inside a window as section 2 draws it. Only the clock is faked (its
   requestAnimationFrame); everything it writes and reads is the real DOM. */
let win: HTMLElement;
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<div data-app-window="viewers">${renderToStaticMarkup(createElement(AudienceScreen))}</div>`;
  win = document.querySelector<HTMLElement>("[data-app-window]")!;
  root = win.querySelector<HTMLElement>(".ax-aud")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const scrolled = () => root.querySelector<HTMLElement>(".ax-pg")!.style.transform;
const dimmed = () => [...root.querySelectorAll("[data-wedge].dim")].map((g) => g.getAttribute("data-wedge"));

describe("section 2: the app's Audience page, the ring then Who they are", () => {

  it("draws the page as the app does at rest, ring first: the ring of 1,000, the account, the main button, Who they are with four rows and All 10", () => {
    expect([...root.querySelector(".ax-pg")!.children].map((el) => el.className)).toEqual(["ax-rstage", "ax-srcc", "ax-pri", "ax-groups"]);
    expect(root.querySelectorAll("[data-wedge]")).toHaveLength(10);
    const dots = [...root.querySelectorAll(".ax-wi")].reduce((n, p) => n + (p.getAttribute("d")!.match(/M/g)?.length ?? 0), 0);
    expect(dots).toBe(1000);
    expect(root.querySelector(".ax-rc")!.textContent).toBe("1,000viewers");
    expect(root.querySelector(".ax-srcc b")!.textContent).toBe("Your account");
    expect(root.querySelector(".ax-srcc > div > span")!.textContent).toBe("TikTok · read 2 Dec · 12 videos");
    expect(root.querySelector(".ax-pri")!.textContent).toBe("Try a video on them");
    // the app's groups card: four rows, largest share first, each in its own words; then "All 10" (groups-card.tsx)
    const rows = [...root.querySelectorAll(".ax-groups li")];
    expect(ROWS_FIRST).toBe(4);
    expect(rows.map((li) => li.querySelector("b")!.textContent)).toEqual(BY_SHARE.slice(0, 4).map((g) => g.name));
    expect(rows.map((li) => li.querySelector("em")!.textContent)).toEqual(BY_SHARE.slice(0, 4).map((g) => `${g.share}%`));
    for (const li of rows) expect(li.querySelector(".ax-gr > span > span")!.textContent).toMatch(/^“.+”$/);
    expect(root.querySelector(".ax-all")!.textContent).toBe("All 10");
    // no group's sheet (owner 2026-12-09), no row picked, every wedge lit; a drawing of the app adds no heading
    expect(root.querySelector(".ax-sheet, .ax-scrim, [data-sheet], .ax-gr.on")).toBeNull();
    expect(dimmed()).toEqual([]);
    expect(root.textContent).not.toMatch(/How they judge a video|Seen in your numbers|of 1,000 viewers/);
    expect(root.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull();
    expect(root.textContent).not.toMatch(/Stays for|Scrolls when|Gone by|Ideas for them|Interests/);
  });

  it("plays its loop: at rest with the ring whole, the page down to Who they are, back up, a fade", () => {
    expect(viewersAt(0.5)).toEqual({ all: 1, scroll: 0 });
    expect(viewersAt(2)).toEqual({ all: 1, scroll: 0 });
    expect(viewersAt(4)).toEqual({ all: 1, scroll: 1 });
    expect(viewersAt(6.5)).toEqual({ all: 1, scroll: 1 });
    expect(viewersAt(8)).toEqual({ all: 1, scroll: 0 });
    expect(viewersAt(8.9).all).toBeCloseTo(0, 6);
    // it wraps: a loop later is the same moment
    expect(viewersAt(3 + VIEWERS.loop)).toEqual(viewersAt(3));
  });

  it("stands at rest once made, the whole ring lit; the clock scrolls the page and never opens a sheet", () => {
    const v = createViewers(win);
    expect(scrolled()).toBe("");
    expect(root.style.opacity).toBe("1.000");
    v.play();
    vi.advanceTimersByTime(4500);
    expect(scrolled()).toMatch(/^translateY\(/);
    expect(root.hasAttribute("data-sheet")).toBe(false);
    expect(dimmed()).toEqual([]);
    vi.advanceTimersByTime(3800);
    expect(scrolled()).toBe("");
    v.pause();
    expect(vi.getTimerCount()).toBe(0);
    v.destroy();
  });

  it("holds the page at rest at the top as its final frame (reduced motion), and at rest again on a restart", () => {
    const v = createViewers(win);
    v.finalFrame();
    expect(scrolled()).toBe("");
    expect(root.style.opacity).toBe("1.000");
    expect(dimmed()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    v.restart();
    expect(scrolled()).toBe("");
    v.destroy();
  });
});
