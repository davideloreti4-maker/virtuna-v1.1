/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LABELS } from "../platform/panels/chat";
import { AudienceScreen } from "../platform/panels/audience";
import { SAMPLE } from "../sample";
import StealScreens, { APP, GRID, LINK } from "../steal/steal-screens";
import { SCORE } from "../steal/steal-script";

afterEach(cleanup);

/** The 270° arc from 135° every gauge in the app is (result/gauge.tsx, answer-gauge.tsx): it starts lower left and ends
    lower right, at one height, and takes the long way round. */
function expectAppArc(d: string) {
  const m = /^M([\d.]+) ([\d.]+)A([\d.]+) [\d.]+ 0 1 1 ([\d.]+) ([\d.]+)$/.exec(d);
  expect(m, d).not.toBeNull();
  const [x0, y0, r, x1, y1] = m!.slice(1).map(Number) as [number, number, number, number, number];
  expect(y0).toBeCloseTo(y1, 1);
  expect(x1 - x0).toBeCloseTo(r * Math.SQRT2, 0);
}

describe("section 1's window: the app's own screens, from a viral video to her own hook, tested", () => {
  it("is Discover's Outliers, the video's page with its sheet, then the chat the remix opens, in the app's words", () => {
    const { container: c } = render(<StealScreens />);
    // Discover (discover-words.ts), no top bar (owner 2026-12-08): the three tabs, the search; four videos, the one she
    // taps last
    expect(c.textContent).not.toMatch(/^Discover|Video\b/);
    for (const t of APP.tabs) expect(c.querySelector('[data-sx="disc"]')!.textContent).toContain(t);
    expect(screen.getByText(APP.search)).toBeTruthy();
    expect(GRID).toHaveLength(4);
    expect(GRID.at(-1)).toBe(SAMPLE.proven[0]);
    expect(c.querySelectorAll('[data-sx="grid"] img')).toHaveLength(4);
    // the video's page and its two actions, then the sheet's question and its one button
    const video = c.querySelector('[data-sx="video"]')!;
    expect(video.textContent).toContain(`10× ${APP.their}`);
    expect(video.textContent).toContain(APP.test);
    expect(video.textContent).toContain(APP.remix);
    expect(screen.getByText(APP.sheet)).toBeTruthy();
    expect(c.querySelector('[data-sx="go"]')!.textContent).toBe(APP.go);
    // the chat: her turn is the video's link; the remix card's headline is HER hook; its slot runs to the hook's number
    expect(c.querySelector('[data-sx="link"]')!.textContent).toBe(LINK);
    const card = c.querySelector('[data-sx="card"]')!;
    expect(card.textContent).toContain(`“${SAMPLE.remix.hook}”`);
    for (const step of SAMPLE.remix.steps) expect(card.textContent).toContain(step);
    const slot = card.querySelector(".ax-slot")!;
    expect(slot.getAttribute("data-g")).toBe("empty");
    expect(slot.querySelector("[data-slot-label]")!.textContent).toBe(LABELS.simulateHook);
    expect(slot.querySelector(".ax-g-v")!.getAttribute("stroke-dasharray")).toBe(`${SCORE} 100`);
    expect(SCORE).toBe(64);
  });

  it("draws every gauge as the app's 270° arc from 135°", () => {
    const { container } = render(<StealScreens />);
    const arcs = [...container.querySelectorAll(".ax-g-tr, .ax-g-v")].map((p) => p.getAttribute("d")!);
    expect(arcs.length).toBeGreaterThanOrEqual(2);
    for (const d of arcs) expectAppArc(d);
  });
});

describe("both windows", () => {
  it("say nowhere what the app does not say, and are pictures: no link, no button, no clip", () => {
    const { container } = render(
      <>
        <StealScreens />
        <AudienceScreen />
      </>,
    );
    const said = `${container.textContent} ${[...container.querySelectorAll("[aria-label]")].map((n) => n.getAttribute("aria-label")).join(" ")}`;
    for (const gone of ["Stays for", "Scrolls when", "Simulate the new opening", "Message Attila", "of every 100 viewers", "Remix this for me", "× usual", "Find proven", "Brain"]) {
      expect(said, gone).not.toContain(gone);
    }
    expect(container.querySelector(".ch-m, .amk")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("video")).toBeNull();
  });

  it("load their pictures lazily and at low priority: nothing in them competes with the first paint", () => {
    const { container } = render(<StealScreens />);
    for (const img of container.querySelectorAll("img")) {
      // next/image pictures (the remix card's source) are lazy by default
      if (img.getAttribute("src")?.startsWith("/_next/image")) continue;
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("fetchpriority", "low");
    }
  });
});
