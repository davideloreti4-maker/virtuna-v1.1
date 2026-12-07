/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("@/components/audience-lens/CortexCanvas", () => ({ default: () => null })); // WebGL is a browser boundary
import { AudiencePanel } from "../platform/panels/audience";
import { BrainPanel } from "../platform/panels/brain";
import { DiscoverPanel } from "../platform/panels/discover";
import { RemixPanel } from "../platform/panels/remix";
import { ScrollPanel } from "../platform/panels/scroll";
import { StrategistPanel } from "../platform/panels/strategist";
import { SAMPLE } from "../sample";

afterEach(cleanup);

/** The 270° arc from 135° every gauge in the app is (result/gauge.tsx, answer-gauge.tsx): it starts lower left and ends
    lower right, at one height, and takes the long way round. */
function expectAppArc(d: string) {
  const m = /^M([\d.]+) ([\d.]+)A([\d.]+) [\d.]+ 0 1 1 ([\d.]+) ([\d.]+)$/.exec(d);
  expect(m, d).not.toBeNull();
  const [x0, y0, r, x1, y1] = m!.slice(1).map(Number) as [number, number, number, number, number];
  expect(y0).toBeCloseTo(y1, 1);
  /* the gap at the bottom is a quarter turn: the two ends are r·√2 apart */
  expect(x1 - x0).toBeCloseTo(r * Math.SQRT2, 0);
}

describe("finished panels under reduced motion", () => {
  it("strategist shows the question and the whole answer, each sentence ended", () => {
    render(<StrategistPanel active={false} reduced />);
    expect(screen.getByText("Why did they scroll at 0:03?")).toBeTruthy();
    const [p1, p2] = screen.getAllByTestId("answer-sentence");
    expect(p1!.textContent).toBe(
      "A third left before anything was on screen. You say hello first, and four groups don’t wait: Fast scrollers, Savers, From other niches and Searchers.",
    );
    expect(p2!.textContent).toBe("Open on the receipt instead, and say hello later.");
    expect(screen.getByText("A third leave by 0:03.")).toBeTruthy();
    /* the app's own labels only: no button of the page's making, and no link out of the imitated app */
    expect(screen.queryByText("Simulate the new opening")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("remix ends on the five hooks, simulated, with the measured line under them", () => {
    const { container } = render(<RemixPanel active={false} reduced />);
    expect([...container.querySelectorAll(".ax-row .ax-g-n")].map((n) => n.textContent)).toEqual(SAMPLE.hooks.map((h) => String(h.score)));
    expect(container.querySelector(".ax-pack")!.getAttribute("data-hk")).toBe("scored");
    expect(screen.getByText("Hook 1 leads by 12 points.")).toBeTruthy();
    expect(container.querySelectorAll(".ax-part:not(.in), .ax-part:not(.on)")).toHaveLength(0);
    /* the demo's own buttons are drawn, not controls */
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("discover shows the app's Discover: its three places, its field, the count, and eight cards with no button on them", () => {
    const { container } = render(<DiscoverPanel />);
    expect([...container.querySelectorAll(".ax-tabs span")].map((t) => `${t.textContent}${t.classList.contains("on") ? "*" : ""}`)).toEqual(["Outliers*", "Collections", "Watchlist"]);
    expect(container.querySelector(".ax-search span")!.textContent).toBe("Search outliers or a @handle");
    expect(container.querySelector(".ax-count b")!.textContent).toBe("Food · 8 videos");
    const cards = [...container.querySelectorAll(".ax-vc")];
    expect(cards.map((c) => c.querySelector(".ax-vf b")!.textContent)).toEqual(SAMPLE.proven.map((p) => p.title));
    /* the badge is the multiple alone ("▲ 27×": the ▲ is drawn), the foot "@handle · views" */
    expect(cards.map((c) => c.querySelector(".ax-badge")!.textContent)).toEqual(["10×", "27×", "16×", "34×", "12×", "21×", "9×", "14×"]);
    for (const c of cards) expect(c.querySelector(".ax-badge svg")).not.toBeNull();
    expect(cards[1]!.querySelector(".ax-vf span")!.textContent).toBe("@ren-wok-nights · 1.2M");
    expect(container.textContent).not.toMatch(/usual|Remix/);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    /* one grid, still: nothing drifts, nothing is drawn twice */
    expect(container.querySelectorAll(".ax-grid")).toHaveLength(1);
    expect(container.querySelector("[aria-hidden='true'] .ax-vc")).toBeNull();
  });

  it("draws every gauge as the app's 270° arc from 135°, never a 300° ring", () => {
    const { container } = render(
      <>
        <StrategistPanel active={false} reduced />
        <RemixPanel active={false} reduced />
      </>,
    );
    const arcs = [...container.querySelectorAll(".ax-g-tr, .ax-g-v, .ax-dial path")].map((p) => p.getAttribute("d")!);
    expect(arcs.length).toBeGreaterThan(10);
    for (const d of arcs) expectAppArc(d);
    expect(container.querySelector("circle[stroke-dasharray], [transform*='rotate(120']")).toBeNull();
    /* a done gauge is filled to its number out of 100 */
    expect(container.querySelector(".ax-row .ax-g-v")!.getAttribute("stroke-dasharray")).toBe(`${SAMPLE.hooks[0]!.score} 100`);
  });

  it("says nowhere what the app does not say", () => {
    const { container } = render(
      <>
        <ScrollPanel active={false} reduced />
        <AudiencePanel active={false} reduced />
        <BrainPanel active={false} reduced />
        <StrategistPanel active={false} reduced />
        <DiscoverPanel />
        <RemixPanel active={false} reduced />
      </>,
    );
    const said = `${container.textContent} ${[...container.querySelectorAll("[aria-label]")].map((n) => n.getAttribute("aria-label")).join(" ")}`;
    for (const gone of ["Stays for", "Scrolls when", "Simulate the new opening", "Message Attila", "of every 100 viewers", "Tested again", "Remix this for me", "× usual", "Find proven"]) {
      expect(said, gone).not.toContain(gone);
    }
    /* no name and no brand mark above an answer (the app dropped them on 2026-12-04) */
    expect(container.querySelector(".ch-m, .amk")).toBeNull();
    /* and no clip plays inside a panel: the app's small player shows the scene's frame */
    expect(container.querySelector("video")).toBeNull();
  });
});
