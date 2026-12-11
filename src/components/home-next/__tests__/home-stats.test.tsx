/** @vitest-environment happy-dom */

/**
 * HomeStats — Home's stats line in its three variants (plan 2026-12-11-home-stats-line, Part A), rendered for real,
 * and HomeScreen drawing it under the greeting. Every value comes in as a prop: nothing is stubbed. Whether a figure
 * fits on a phone is layout (a real browser, captured by the controller), not something happy-dom can measure.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";

import type { AccountStats } from "@/hooks/queries/use-account-stats";

import { HomeScreen, type HomeScreenProps } from "../home-screen";
import { HomeStats, formatShare, statFigures, statsVariantOf } from "../home-stats";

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

describe("statsVariantOf / formatShare / statFigures", () => {
  it("only a, b and c are variants", () => {
    expect(["a", "b", "c"].map(statsVariantOf)).toEqual(["a", "b", "c"]);
    for (const other of [null, undefined, "", "d", "A", " a", "ab"]) expect(statsVariantOf(other)).toBeNull();
  });

  it("engagement as a percent with one decimal at most", () => {
    expect(formatShare(0.0483)).toBe("4.8%");
    expect(formatShare(0.05)).toBe("5%");
    expect(formatShare(0.1236)).toBe("12.4%");
    expect(formatShare(0)).toBe("0%");
  });

  it("followers, avg views, engagement, compact; YouTube counts subscribers; a null figure is left out", () => {
    expect(statFigures(STATS).map((f) => [f.value, f.label, f.word])).toEqual([
      ["146.3M", "Followers", "followers"],
      ["2.1M", "Avg views", "avg views"],
      ["4.8%", "Engagement", "engagement"],
    ]);
    expect(statFigures({ ...STATS, platform: "youtube" })[0]).toMatchObject({ label: "Subscribers", word: "subscribers" });
    expect(statFigures({ ...STATS, avgViews: null, engagement: null }).map((f) => f.key)).toEqual(["followers"]);
  });
});

describe("HomeStats", () => {
  it("no stats, or no variant: nothing", () => {
    const { container, rerender } = render(<HomeStats stats={null} variant="a" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<HomeStats stats={undefined} variant="b" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<HomeStats stats={STATS} variant={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a: one quiet line, read in order; drawn with the handle last in the DOM, so a narrow phone drops it first", () => {
    render(<HomeStats stats={STATS} variant="a" />);
    const shown = line()!;
    expect(shown.tagName).toBe("P");
    expect(shown).toHaveClass("text-meta", "text-foreground-secondary", "text-center");
    // What a screen reader hears: the whole line, in order.
    expect(screen.getByText("@nia.tests, 146.3M followers, 2.1M avg views, 4.8% engagement")).toHaveClass("sr-only");
    // What is drawn: one row, right to left, clipped at one line; the handle is the DOM's last part.
    const row = shown.querySelector<HTMLElement>("[aria-hidden]")!;
    expect(row).toHaveClass("flex-row-reverse", "flex-wrap", "overflow-hidden", "h-[18px]");
    const parts = [...row.children].map((part) => part.getAttribute("data-stat-part"));
    expect(parts).toEqual(["engagement", "avgViews", "followers", "handle"]);
    // Each part but the last drawn (engagement) carries the separator after it.
    expect([...row.children].map((part) => part.textContent)).toEqual([
      "4.8% engagement",
      "2.1M avg views·",
      "146.3M followers·",
      "@nia.tests·",
    ]);
  });

  it("b: three figures, each number over its label, hairlines between, no card", () => {
    render(<HomeStats stats={STATS} variant="b" />);
    const shown = line()!;
    expect(shown.tagName).toBe("DL");
    expect(shown).toHaveClass("divide-x", "divide-border");
    expect(shown.className).not.toMatch(/\b(bg-|shadow-|rounded-)/);
    const figures = [...shown.children] as HTMLElement[];
    expect(figures.map((f) => [f.querySelector("dt")!.textContent, f.querySelector("dd")!.textContent])).toEqual([
      ["Followers", "146.3M"],
      ["Avg views", "2.1M"],
      ["Engagement", "4.8%"],
    ]);
    // The label is the term (first, read first), drawn under the number.
    expect(figures[0]).toHaveClass("flex-col-reverse");
    expect(figures[0]!.querySelector("dd")).toHaveClass("text-ui", "font-medium", "text-foreground", "tabular-nums");
    expect(figures[0]!.querySelector("dt")).toHaveClass("text-meta", "text-foreground-muted");
    expect(screen.queryByText("@nia.tests")).toBeNull();
  });

  it("c: the handle with its platform's mark in ink, then a quiet pill per figure, one row", () => {
    render(<HomeStats stats={STATS} variant="c" />);
    const shown = line()!;
    expect(shown).toHaveClass("flex-wrap", "overflow-hidden", "h-[22px]");
    const handle = shown.querySelector<HTMLElement>('[data-stat-part="handle"]')!;
    expect(handle).toHaveTextContent("@nia.tests");
    expect(handle.querySelector('[data-platform-logo="tiktok"]')).not.toBeNull();
    // Ink, not the platform's colour badge.
    expect(shown.querySelector("[data-platform-badge]")).toBeNull();
    const pills = [...shown.querySelectorAll<HTMLElement>("[data-stat]")];
    expect(pills.map((p) => p.textContent)).toEqual(["146.3M followers", "2.1M avg views", "4.8% engagement"]);
    for (const pill of pills) expect(pill).toHaveClass("rounded-full", "bg-surface-sunken", "text-meta", "whitespace-nowrap");
  });

  it.each(["a", "b", "c"] as const)("%s: a null figure is left out, YouTube says subscribers", (variant) => {
    render(<HomeStats stats={{ ...STATS, platform: "youtube", avgViews: null }} variant={variant} />);
    const text = line()!.textContent!;
    expect(text).toMatch(/subscribers/i);
    expect(text).not.toMatch(/followers/i);
    expect(text).not.toMatch(/avg views/i);
    expect(text).toContain("4.8%");
  });

  it.each(["a", "b", "c"] as const)("%s: no axe violations", async (variant) => {
    const { container } = render(<HomeStats stats={STATS} variant={variant} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (as in home-screen.test.tsx)
    expect(await axe(container)).toHaveNoViolations();
  });

  it("the copy: no em dash, no arrow", () => {
    for (const variant of ["a", "b", "c"] as const) {
      const { container, unmount } = render(<HomeStats stats={STATS} variant={variant} />);
      expect(container.textContent).not.toMatch(/[—→←⇒]|->/);
      unmount();
    }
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

  it("right under the greeting's row, above the skills card", () => {
    render(<HomeScreen {...props({ stats: STATS, statsVariant: "b" })} />);
    const shown = line()!;
    const head = shown.previousElementSibling as HTMLElement;
    expect(head).toHaveAttribute("data-part", "head");
    expect(within(head).getByRole("heading", { level: 1 })).toHaveTextContent("Good morning, Nia.");
    expect(shown).toHaveClass("mt-2");
    // The skills card comes after it.
    const stage = screen.getByRole("group", { name: "Stage" });
    expect(shown.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no variant, or no stats: Home exactly as before", () => {
    // The same markup, React's generated ids aside.
    const markup = (el: HTMLElement) => el.innerHTML.replace(/_r_[a-z0-9]+_/g, "_r_");
    const { container: before } = render(<HomeScreen {...props()} />);
    const html = markup(before);
    cleanup();
    const { container: withStats } = render(<HomeScreen {...props({ stats: STATS, statsVariant: null })} />);
    expect(markup(withStats)).toBe(html);
    cleanup();
    const { container: noStats } = render(<HomeScreen {...props({ stats: null, statsVariant: "a" })} />);
    expect(markup(noStats)).toBe(html);
  });

  it("not in the first run (its status line is under the greeting) nor on the empty chat", () => {
    render(
      <HomeScreen
        {...props({ stats: STATS, statsVariant: "a", firstRun: { face: <span />, status: <span>Building</span>, card: <div /> } })}
      />,
    );
    expect(line()).toBeNull();
    cleanup();
    render(<HomeScreen {...props({ stats: STATS, statsVariant: "a", mode: "chat" })} />);
    expect(line()).toBeNull();
  });
});
