/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BY_SHARE } from "../platform/panel-kit";
import { AudiencePanel } from "../platform/panels/audience";
import { createAudience, OPEN, WAIT } from "../platform/panels/audience-engine";

/* The engine runs on the panel's own server markup. Only the clock is faked (its one timer); everything it writes and
   reads is the real DOM. */
let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = renderToStaticMarkup(createElement(AudiencePanel, { active: false, reduced: false }));
  root = document.querySelector<HTMLElement>(".ax-aud")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const sheet = () => root.querySelector<HTMLElement>(".ax-sheet")!;
const open = () => root.getAttribute("data-sheet") === "open";
const dimmed = () => [...root.querySelectorAll("[data-wedge].dim")].map((g) => g.getAttribute("data-wedge"));

describe("your audience: the app's Audience page, and one group's sheet", () => {
  it("opens Fast scrollers, the first by share of the groups gone by 0:03", () => {
    expect(BY_SHARE[OPEN]!.name).toBe("Fast scrollers");
    expect(BY_SHARE.map((g) => g.name)).toEqual(["Loyal followers", "Silent viewers", "Commenters", "Sharers", "Fast scrollers", "Savers", "Niche experts", "From other niches", "Searchers", "Shoppers"]);
  });

  it("is served with the group's sheet open, holding what the app's sheet holds", () => {
    expect(open()).toBe(true);
    const parts = [...sheet().querySelectorAll("p")].map((n) => n.textContent);
    expect(root.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull(); // a drawing of the app adds no heading to the page
    expect(parts).toEqual([
      "Fast scrollers",
      "120 of 1,000 viewers",
      "“Show me the food in the first second or I’m gone.”",
      "How they judge a video",
      BY_SHARE[OPEN]!.judge,
      "Seen in your numbers",
      BY_SHARE[OPEN]!.seen,
    ]);
    /* the other nine wedges step back, and the ring's centre says the group's count over its name */
    expect(dimmed()).toHaveLength(9);
    expect(dimmed()).not.toContain("Fast scrollers");
    expect(root.querySelector(".ax-swap .b")!.textContent).toBe("120Fast scrollers");
  });

  it("has none of the invented rows, strips or layouts", () => {
    expect(root.textContent).not.toMatch(/Stays for|Scrolls when|last video|Gone by|Stayed to the end/);
    expect(root.querySelector(".vw-dots, .vw-dl, .vw-rows")).toBeNull();
    /* the sheet is a layer over the page (a scrim under it), not a column beside the list */
    expect(sheet().previousElementSibling!.className).toBe("ax-scrim");
    expect(sheet().parentElement).toBe(root);
  });

  it("draws the page as the app does, ring first: the ring of 1,000, the account, the main button, then Who they are", () => {
    /* the page's order (spec 2026-12-07-audience-ring-first) */
    expect([...root.querySelector(".ax-pg")!.children].map((el) => el.className)).toEqual(["ax-rstage", "ax-srcc", "ax-pri", "ax-groups"]);
    expect(root.querySelectorAll("[data-wedge]")).toHaveLength(10);
    const dots = [...root.querySelectorAll("[data-wedge] path")].reduce((n, p) => n + (p.getAttribute("d")!.match(/M/g) ?? []).length, 0);
    expect(dots).toBe(1000);
    expect(root.querySelector(".ax-swap .a")!.textContent).toBe("1,000viewers");
    /* the ring at full size on its own card, its centre inside it: no small copy, no scaling */
    const ring = root.querySelector<HTMLElement>(".ax-rstage > .ax-ring")!;
    expect([ring.style.width, ring.style.height]).toEqual(["286px", "286px"]);
    expect(ring.style.transform).toBe("");
    expect(ring.querySelector(".ax-rc")).not.toBeNull();
    expect(root.querySelector(".ax-rsm")).toBeNull();
    /* the account it was read from, More at its right (not the old round Read again) */
    expect(root.querySelector(".ax-srcc b")!.textContent).toBe("Your account");
    expect(root.querySelector(".ax-srcc > div > span")!.textContent).toBe("TikTok · read 2 Dec · 12 videos");
    expect(root.querySelector(".ax-srcc .ax-rb")!.getAttribute("data-glyph")).toBe("more");
    expect(root.querySelector(".ax-pri")!.textContent).toBe("Try a video on them");
    const rows = [...root.querySelectorAll(".ax-groups li")];
    expect(rows.map((li) => li.querySelector("b")!.textContent)).toEqual(BY_SHARE.map((g) => g.name));
    expect(rows.map((li) => li.querySelector("em")!.textContent)).toEqual(BY_SHARE.map((g) => `${g.share}%`));
    for (const li of rows) expect(li.querySelector(".ax-gr > span > span")!.textContent).toMatch(/^“.+”$/);
    expect(root.querySelector(".ax-gh")!.textContent).toBe("Who they areshare of your viewers");
    /* what the app's page no longer has, and what it draws only with a written read, is not drawn */
    expect(root.textContent).not.toMatch(/Simulate a video for them|All 10|Ideas for them|What works with them|Interests/);
    expect(root.querySelector(".ax-all")).toBeNull();
  });

  it("tints the open group's row while its sheet is open, and no row at rest", () => {
    const tinted = () => [...root.querySelectorAll(".ax-gr.on")].map((r) => r.getAttribute("data-row"));
    expect(tinted()).toEqual(["Fast scrollers"]);
    const a = createAudience(root);
    expect(tinted()).toEqual([]);
    a.play();
    vi.advanceTimersByTime(WAIT + 10);
    expect(tinted()).toEqual(["Fast scrollers"]);
    a.destroy();
    expect(tinted(), "destroyed, the server's markup is back").toEqual(["Fast scrollers"]);
  });

  it("waits at rest once made: the whole ring lit, no sheet", () => {
    const a = createAudience(root);
    expect(open()).toBe(false);
    expect(dimmed()).toEqual([]);
    a.destroy();
  });

  it("opens the group a moment after it plays, and then stays on it: nothing walks from group to group", () => {
    const a = createAudience(root);
    a.play();
    vi.advanceTimersByTime(WAIT - 50);
    expect(open()).toBe(false);
    vi.advanceTimersByTime(100);
    expect(open()).toBe(true);
    expect(dimmed()).toHaveLength(9);
    const shown = sheet().textContent;
    vi.advanceTimersByTime(60_000);
    expect(open()).toBe(true);
    expect(sheet().textContent).toBe(shown);
    expect(vi.getTimerCount()).toBe(0);
    a.destroy();
  });

  it("drops its wait when paused, and starts again at rest when played", () => {
    const a = createAudience(root);
    a.play();
    vi.advanceTimersByTime(WAIT - 200);
    a.pause();
    vi.advanceTimersByTime(5000);
    expect(open()).toBe(false);
    a.play();
    vi.advanceTimersByTime(WAIT + 10);
    expect(open()).toBe(true);
    /* played again after it opened (the chapter was left and came back): at rest first, then it opens */
    a.pause();
    a.play();
    expect(open()).toBe(false);
    vi.advanceTimersByTime(WAIT + 10);
    expect(open()).toBe(true);
    a.destroy();
  });

  it("holds the open sheet as its final frame", () => {
    const a = createAudience(root);
    a.finalFrame();
    expect(open()).toBe(true);
    expect(dimmed()).toHaveLength(9);
    expect(vi.getTimerCount()).toBe(0);
    a.destroy();
  });

  it("leaves the server's markup and nothing scheduled when destroyed", () => {
    const server = root.outerHTML;
    const a = createAudience(root);
    a.play();
    vi.advanceTimersByTime(300);
    a.destroy();
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    a.play();
    expect(vi.getTimerCount()).toBe(0);
    expect(root.outerHTML).toBe(server);
  });
});
