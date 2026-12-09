/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { setFunnelSink } from "@/lib/analytics/funnel-events";
import { TRIAL } from "@/lib/pricing";
import { AttilaLanding } from "../landing";
import { SCALE } from "../scale";
import { WORDS } from "../words";

const seen: { event: string; payload: Record<string, unknown> }[] = [];
setFunnelSink(({ event, payload }) => seen.push({ event, payload: Object.fromEntries(Object.entries(payload).filter(([k]) => k !== "sinceViewMs")) }));

afterEach(() => {
  cleanup();
  seen.length = 0;
});

const ACTION = `Try Attila for ${TRIAL.price}`;

describe("the bar over the header (owner 2026-12-09: trust + the $1)", () => {
  it("says the dataset as a floor, then the action, in one line", () => {
    render(<AttilaLanding />);
    const bar = screen.getByRole("complementary", { name: WORDS.bar.label });
    expect(bar.textContent).toBe(`10M+ videos analyzed·${ACTION}`);
    // the floor is never more than the counted figure
    expect(Number(bar.textContent!.match(/^(\d+)M\+/)![1]) * 1e6).toBeLessThanOrEqual(SCALE.dataset);
    // no rank the page cannot back
    expect(bar.textContent).not.toMatch(/#1|best|first|leading/i);
  });

  it("stands first on the page, above the header and outside it (the header holds no action)", () => {
    const { container } = render(<AttilaLanding />);
    const bar = screen.getByRole("complementary", { name: WORDS.bar.label });
    const header = screen.getByRole("banner");
    expect(bar.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(header.contains(bar)).toBe(false);
    expect(header.querySelector('a[href^="/start"]')).toBeNull();
    // nothing drawn before it: only the funnel's mark, a <script> (field-room.tsx)
    const before = container.querySelector("[data-landing]")!.firstElementChild!;
    expect(before.tagName).toBe("SCRIPT");
    expect(before.nextElementSibling).toBe(bar);
  });

  it("is the page's start link: /start, named by its words, not a main button, counted as the bar", () => {
    render(<AttilaLanding />);
    const bar = screen.getByRole("complementary", { name: WORDS.bar.label });
    const links = within(bar).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName(ACTION);
    expect(links[0]).toHaveAttribute("href", "/start");
    // the floating bar on phones does not wait on it
    expect(links[0]).not.toHaveAttribute("data-start-main");
    fireEvent.click(links[0]!);
    expect(seen.filter((e) => e.event === "landing_start").map((e) => e.payload)).toEqual([{ where: "bar" }]);
  });
});
