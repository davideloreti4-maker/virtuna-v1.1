/** @vitest-environment happy-dom */

/**
 * HomeStats: Home's stats line (plan 2026-12-11-home-stats-line; variant b, the owner's pick), rendered for real, and
 * HomeScreen drawing it under the greeting. Every value comes in as a prop: nothing is stubbed. The phone's room
 * thresholds it moves are layout (a real browser), not something happy-dom can measure.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";

import type { AccountStats } from "@/hooks/queries/use-account-stats";

import { HomeScreen, type HomeScreenProps } from "../home-screen";
import { HomeStats, formatShare, statFigures } from "../home-stats";

afterEach(() => {
  cleanup();
});

const STATS: AccountStats = {
  accountId: "acct-1",
  platform: "tiktok",
  handle: "nia.tests",
  followers: 146_300_000,
  avgViews: 2_100_000,
  engagement: 0.0483,
  countedOn: "2026-12-11",
  stale: false,
};

const line = () => document.querySelector<HTMLElement>('[data-part="stats"]');
/** Each figure as [label, number]. */
const figures = (el: HTMLElement) =>
  [...el.children].map((f) => [f.querySelector("dt")!.textContent, f.querySelector("dd")!.textContent]);

describe("formatShare / statFigures", () => {
  it("engagement as a percent with one decimal at most", () => {
    expect(formatShare(0.0483)).toBe("4.8%");
    expect(formatShare(0.05)).toBe("5%");
    expect(formatShare(0.1236)).toBe("12.4%");
    expect(formatShare(0)).toBe("0%");
  });

  it("followers, avg views, engagement, compact; YouTube counts subscribers; a null figure is left out", () => {
    expect(statFigures(STATS).map((f) => [f.value, f.label])).toEqual([
      ["146.3M", "Followers"],
      ["2.1M", "Avg views"],
      ["4.8%", "Engagement"],
    ]);
    expect(statFigures({ ...STATS, platform: "youtube" })[0]).toMatchObject({ label: "Subscribers" });
    expect(statFigures({ ...STATS, avgViews: null, engagement: null }).map((f) => f.key)).toEqual(["followers"]);
  });
});

describe("HomeStats", () => {
  it("no stats and nothing on its way: nothing", () => {
    const { container, rerender } = render(<HomeStats stats={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<HomeStats stats={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("three figures, each number over its label, hairlines between, no card", () => {
    render(<HomeStats stats={STATS} />);
    const shown = line()!;
    expect(shown.tagName).toBe("DL");
    expect(shown).toHaveClass("flex", "justify-center", "divide-x", "divide-border");
    expect(shown.className).not.toMatch(/\b(bg-|shadow-|rounded-|invisible)/);
    expect(shown).not.toHaveAttribute("data-pending");
    expect(figures(shown)).toEqual([
      ["Followers", "146.3M"],
      ["Avg views", "2.1M"],
      ["Engagement", "4.8%"],
    ]);
    // The label is the term (first, read first), drawn under the number.
    const first = shown.children[0] as HTMLElement;
    expect(first).toHaveClass("flex-col-reverse");
    expect(first.querySelector("dd")).toHaveClass("text-ui", "font-medium", "text-foreground", "tabular-nums");
    expect(first.querySelector("dt")).toHaveClass("text-meta", "text-foreground-muted");
    // No handle, no platform mark: the picture above says whose they are.
    expect(screen.queryByText(/@nia\.tests/)).toBeNull();
  });

  it("a null figure is left out, YouTube says subscribers", () => {
    render(<HomeStats stats={{ ...STATS, platform: "youtube", avgViews: null }} />);
    expect(figures(line()!)).toEqual([
      ["Subscribers", "146.3M"],
      ["Engagement", "4.8%"],
    ]);
  });

  it("on their way: the row holds its place, unseen, with the same two lines; then the figures", () => {
    const { rerender } = render(<HomeStats stats={null} pending />);
    const held = line()!;
    expect(held).toHaveAttribute("data-pending");
    expect(held).toHaveClass("invisible");
    expect(figures(held)).toEqual([[" ", " "]]);
    expect(held.querySelector("dd")).toHaveClass("text-ui");
    expect(held.querySelector("dt")).toHaveClass("text-meta");
    rerender(<HomeStats stats={STATS} pending />);
    expect(line()).not.toHaveClass("invisible");
    expect(figures(line()!)).toHaveLength(3);
  });

  it("no axe violations; no em dash or arrow in the copy", async () => {
    const { container } = render(<HomeStats stats={STATS} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (as in home-screen.test.tsx)
    expect(await axe(container)).toHaveNoViolations();
    expect(container.textContent).not.toMatch(/[—→←⇒]|->/);
  });
});

describe("HomeScreen draws the stats line", () => {
  function props(over: Partial<HomeScreenProps> = {}): HomeScreenProps {
    return {
      greeting: "Good morning, Nia.",
      field: <div data-testid="slot" />,
      activeSkill: null,
      onPickSkill: vi.fn(),
      onClearSkill: vi.fn(),
      onFill: vi.fn(),
      onUpload: vi.fn(),
      recent: [],
      onOpenThread: vi.fn(),
      recentOnDesktop: false,
      ...over,
    };
  }

  it("right under the greeting's row, a direct child of the page (the room thresholds key on it), above the skills card", () => {
    render(<HomeScreen {...props({ stats: STATS })} />);
    const shown = line()!;
    expect(shown.parentElement).toHaveAttribute("data-part", "page");
    const head = shown.previousElementSibling as HTMLElement;
    expect(head).toHaveAttribute("data-part", "head");
    expect(within(head).getByRole("heading", { level: 1 })).toHaveTextContent("Good morning, Nia.");
    expect(shown).toHaveClass("mt-2");
    const stage = screen.getByRole("group", { name: "Stage" });
    expect(shown.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the carousel's room has a threshold for a page with the figures, and one for the picture and the figures", () => {
    render(<HomeScreen {...props({ stats: STATS, remixes: <div data-testid="remixes" /> })} />);
    const room = screen.getByTestId("remixes").parentElement!.parentElement!;
    expect(room.className).toContain("max-md:in-[[data-part=page]:has(>[data-part=stats])]:[@container_home-page_(max-height:559.98px)]:hidden");
    expect(room.className).toContain(
      "max-md:in-[[data-part=page]:has(>[data-part=face]):has(>[data-part=stats])]:[@container_home-page_(max-height:623.98px)]:hidden",
    );
  });

  it("no stats: Home exactly as before", () => {
    // The same markup, React's generated ids aside.
    const markup = (el: HTMLElement) => el.innerHTML.replace(/_r_[a-z0-9]+_/g, "_r_");
    const { container: before } = render(<HomeScreen {...props()} />);
    const html = markup(before);
    cleanup();
    const { container: none } = render(<HomeScreen {...props({ stats: null, statsPending: false })} />);
    expect(markup(none)).toBe(html);
  });

  it("not in the first run (its status line is under the greeting) nor on the empty chat", () => {
    render(
      <HomeScreen {...props({ stats: STATS, statsPending: true, firstRun: { face: <span />, status: <span>Building</span>, card: <div /> } })} />,
    );
    expect(line()).toBeNull();
    cleanup();
    render(<HomeScreen {...props({ stats: STATS, mode: "chat" })} />);
    expect(line()).toBeNull();
  });
});
