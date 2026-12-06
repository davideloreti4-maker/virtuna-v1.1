/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("@/components/audience-lens/CortexCanvas", () => ({ default: () => null })); // WebGL is a browser boundary
import { StrategistPanel } from "../platform/panels/strategist";
import { RemixPanel } from "../platform/panels/remix";
import { DiscoverPanel } from "../platform/panels/discover";
import { SAMPLE } from "../sample";

afterEach(cleanup);

describe("finished panels under reduced motion", () => {
  it("strategist shows the question, the whole answer and the fix", () => {
    render(<StrategistPanel active={false} reduced />);
    expect(screen.getByText("Why did they scroll at 0:03?")).toBeTruthy();
    // a link, not the brief's button (lead's ruling): starting a simulation is the funnel's one action, a plain link to /start
    expect(screen.getByRole("link", { name: "Simulate the new opening" })).toHaveAttribute("href", "/start");
    for (const p of screen.getAllByTestId("answer-sentence")) expect(p.textContent!.trim()).toMatch(/[.?!]$/);
  });
  it("remix ends on the five scored openings", () => {
    render(<RemixPanel active={false} reduced />);
    for (const h of SAMPLE.hooks) expect(screen.getByText(String(h.score))).toBeTruthy();
  });

  /* beyond the brief */
  it("strategist's answer names the four groups gone by 0:03, the curve marks 330 gone, and the fix is the best opening", () => {
    render(<StrategistPanel active={false} reduced />);
    const [p1, p2] = screen.getAllByTestId("answer-sentence");
    expect(p1!.textContent).toBe(
      "A third left before anything was on screen. You say hello first, and four groups don’t wait: Fast scrollers, Savers, From other niches and Searchers.",
    );
    expect(p2!.textContent).toBe("Open on the receipt instead, and say hello later.");
    expect(screen.getByText("0:03 · 330 left")).toBeTruthy();
    expect(screen.getByText(`“${SAMPLE.hooks[0]!.text}”`)).toBeTruthy();
    expect(screen.getByText("A third leave by 0:03.")).toBeTruthy();
  });
  it("remix shows the whole exchange: the ask, the hook and its beats, the timed script, the hooks", () => {
    const { container } = render(<RemixPanel active={false} reduced />);
    expect(screen.getByText("Find proven meal prep videos")).toBeTruthy();
    expect(screen.getByText(`Remix this for me: “${SAMPLE.remix.source}”`)).toBeTruthy();
    for (const b of SAMPLE.remix.beats) expect(screen.getByText(b)).toBeTruthy();
    for (const s of SAMPLE.remix.script) expect(screen.getByText(s.line)).toBeTruthy();
    expect(screen.getByText("Give me 5 hooks for it")).toBeTruthy();
    expect(screen.getByText("Simulate the opening")).toBeTruthy();
    expect(container.querySelectorAll(".ch-in:not(.on), .ch-st:not(.on)")).toHaveLength(0);
    // the demo's own chips are not controls
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    // the three proven videos the chat shows, with their creators
    for (const p of SAMPLE.proven.slice(0, 3)) expect(screen.getAllByText(p.by!).length).toBeGreaterThan(0);
    expect(screen.getByText(`10× their average · ${SAMPLE.remix.views} views`)).toBeTruthy();
  });
  it("discover shows the eight proven videos, each with its multiple and Remix, and hides the loop's copies", () => {
    const { container } = render(<DiscoverPanel active={false} reduced />);
    const shown = [...container.querySelectorAll(".dv-tr:not(.dv-back) .dv-c:not([aria-hidden])")];
    expect(shown.map((c) => c.querySelector("h3")!.textContent)).toEqual(SAMPLE.proven.map((p) => p.title));
    for (const c of container.querySelectorAll(".dv-c")) expect(c.querySelector("b")!.textContent!.trim()).toMatch(/^▲ \d+×$/);
    expect(container.querySelectorAll(".dv-tr:not(.dv-back) .dv-c")).toHaveLength(16);
  });
});
