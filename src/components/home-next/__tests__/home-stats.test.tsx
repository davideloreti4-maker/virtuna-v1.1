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
    expect(figures(held)).toEqual([
      ["Followers", "\u00A0"],
      ["Avg views", "\u00A0"],
      ["Engagement", "\u00A0"],
    ]);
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

  const FACE = { picture: null, initials: "NT", platform: "tiktok" as const, handle: "nia.tests" };

  it("with the figures: one header part (the page's `profile` child) holding the picture, the greeting, the figures", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE })} />);
    const profile = line()!.parentElement!;
    expect(profile).toHaveAttribute("data-part", "profile");
    expect(profile.parentElement).toHaveAttribute("data-part", "page");
    // In the page's order the greeting comes before the figures (a screen reader hears it first).
    expect([...profile.children].map((c) => c.getAttribute("data-part"))).toEqual(["face", "head", "stats"]);
    expect(within(profile.children[1] as HTMLElement).getByRole("heading", { level: 1 })).toHaveTextContent("Good morning, Nia.");
    // No picture of its own above, outside the header.
    expect(document.querySelectorAll('[data-part="face"]')).toHaveLength(1);
    // The skills card after it.
    const stage = screen.getByRole("group", { name: "Stage" });
    expect(profile.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("phone: the picture (1) and the figures (2) in one centred row, the greeting (3) a line of its own; desktop: a column", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE })} />);
    const profile = line()!.parentElement!;
    expect(profile).toHaveClass(
      "flex", "flex-col", "max-md:mt-4", "max-md:flex-row", "max-md:flex-wrap", "max-md:items-center", "max-md:justify-center",
      "max-md:gap-x-4", "max-md:gap-y-4",
    );
    const [face, head, stats] = [...profile.children] as HTMLElement[];
    expect(face).toHaveClass("max-md:order-1", "max-md:mb-0", "mb-4", "max-md:@max-[320px]:hidden");
    expect(stats).toHaveClass("max-md:order-2", "max-md:mt-0", "mt-2");
    expect(head).toHaveClass("max-md:order-3", "max-md:basis-full");
    expect(head).not.toHaveClass("mt-4");
    // The figures share the phone's row with the picture: 10 a side, none at the row's ends.
    expect(stats!.children[0]).toHaveClass("px-4", "max-md:px-2.5", "max-md:first:pl-0", "max-md:last:pr-0");
  });

  it("while the figures are on their way, the same header with the row held unseen (no jump when they land)", () => {
    render(<HomeScreen {...props({ stats: null, statsPending: true, face: FACE })} />);
    const profile = document.querySelector<HTMLElement>('[data-part="profile"]')!;
    expect([...profile.children].map((c) => c.getAttribute("data-part"))).toEqual(["face", "head", "stats"]);
    expect(line()).toHaveAttribute("data-pending");
    expect(line()).toHaveClass("invisible", "max-md:order-2");
  });

  it("the carousel's room: a threshold for the header row with the picture (577) and without it (568)", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE, remixes: <div data-testid="remixes" /> })} />);
    const room = screen.getByTestId("remixes").parentElement!.parentElement!;
    expect(room.className).toContain(
      "max-md:in-[[data-part=page]:has(>[data-part=profile]>[data-part=face])]:[@container_home-page_(max-height:576.98px)]:hidden",
    );
    expect(room.className).toContain("max-md:in-[[data-part=page]:has(>[data-part=profile])]:[@container_home-page_(max-height:567.98px)]:hidden");
    // The picture's own rule, for Home without figures, unchanged.
    expect(room.className).toContain("max-md:in-[[data-part=page]:has(>[data-part=face])]:[@container_home-page_(max-height:576.98px)]:hidden");
    expect(room.className).not.toMatch(/has\(>\[data-part=stats\]\)/);
  });

  it("no stats: Home exactly as before (the picture its own part above the greeting)", () => {
    // The same markup, React's generated ids aside.
    const markup = (el: HTMLElement) => el.innerHTML.replace(/_r_[a-z0-9]+_/g, "_r_");
    const { container: before } = render(<HomeScreen {...props({ face: FACE })} />);
    const html = markup(before);
    cleanup();
    const { container: none } = render(<HomeScreen {...props({ face: FACE, stats: null, statsPending: false })} />);
    expect(markup(none)).toBe(html);
    expect(none.querySelector('[data-part="profile"]')).toBeNull();
    const face = none.querySelector<HTMLElement>('[data-part="face"]')!;
    expect(face.parentElement).toHaveAttribute("data-part", "page");
    expect(face).toHaveClass("max-md:mt-4", "mb-4");
    expect(face.nextElementSibling).toHaveAttribute("data-part", "head");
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
