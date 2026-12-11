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
    // One heading on the page: the greeting, not drawn on a phone but still the heading.
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // No picture of its own above, outside the header.
    expect(document.querySelectorAll('[data-part="face"]')).toHaveLength(1);
    // The skills card after it.
    const stage = screen.getByRole("group", { name: "Stage" });
    expect(profile.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("phone: the picture (1) and the figures (2) in one centred row, the greeting not drawn (still the heading); desktop: a column", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE })} />);
    const profile = line()!.parentElement!;
    expect(profile).toHaveClass(
      "flex", "flex-col", "max-md:mt-4", "max-md:flex-row", "max-md:flex-wrap", "max-md:items-center", "max-md:justify-center",
      "max-md:gap-x-4", "max-md:gap-y-4",
      // Step 4 (`HOME_PAGE`): the row's 16 under the top bar becomes 8 under 466 of page.
      "max-md:[@container_home-page_(max-height:465.98px)]:mt-2!",
    );
    const [face, head, stats] = [...profile.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(face).toHaveClass("max-md:order-1", "max-md:mb-0", "mb-4", "max-md:@max-[320px]:hidden");
    expect(stats).toHaveClass("max-md:order-2", "max-md:mt-0", "mt-2");
    // Visually hidden on a phone only (the page's heading for a screen reader), drawn from md up.
    expect(head).toHaveClass("max-md:sr-only");
    expect(head.className).not.toMatch(/(^|\s)(md:)?sr-only/);
    expect(within(head).getByRole("heading", { level: 1 })).toHaveTextContent("Good morning, Nia.");
    expect(head).not.toHaveClass("mt-4");
    // The figures share the phone's row with the picture: 10 a side, none at the row's ends.
    expect(stats.children[0]).toHaveClass("px-4", "max-md:px-2.5", "max-md:first:pl-0", "max-md:last:pr-0");
  });

  it("while the figures are on their way, the same header with the row held unseen (no jump when they land)", () => {
    render(<HomeScreen {...props({ stats: null, statsPending: true, face: FACE })} />);
    const profile = document.querySelector<HTMLElement>('[data-part="profile"]')!;
    expect([...profile.children].map((c) => c.getAttribute("data-part"))).toEqual(["face", "head", "stats"]);
    expect(line()).toHaveAttribute("data-pending");
    expect(line()).toHaveClass("invisible", "max-md:order-2");
  });

  /** The page's steps on the skills card and the room (the `home-page` container): step 2 (compact) at `c`, step 4 (the
   *  tops to 8) at `s4`, step 5 (the card's padding, its tabs and its list) at `s5`. */
  const q = (px: string) => `max-md:[@container_home-page_(max-height:${px})]`;
  const compactAt = (c: string, s4: string, s5: string) => ({
    guide: [
      `${q(c)}:mt-4`,
      // The second lines stay for a screen reader: sr-only, never display:none.
      `${q(c)}:[&_[data-part=skill-line]]:sr-only`,
      `${q(c)}:[&_[data-part=skill-row]]:min-h-11`,
      `${q(c)}:[&_[data-part=skill-row]]:py-1`,
      `${q(s4)}:mt-2!`,
      `${q(s5)}:py-1`,
      `${q(s5)}:[&_[data-part=skill-bar]]:h-8`,
      `${q(s5)}:[&_ul]:mt-0`,
    ],
    room: [`${q(c)}:mt-3`, `${q(s4)}:mt-2!`],
  });
  const parts = () => ({
    guide: document.querySelector<HTMLElement>('[data-part="skill-guide"]')!,
    room: screen.getByTestId("remixes").parentElement!.parentElement!,
    face: document.querySelector<HTMLElement>('[data-part="face"]'),
    head: document.querySelector<HTMLElement>('[data-part="head"]')!,
  });
  const REMIXES = { remixes: <div data-testid="remixes" /> };

  it("the carousel is never hidden for height: only an empty carousel takes its room away", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE, ...REMIXES })} />);
    const { room } = parts();
    expect(room.className).not.toMatch(/max-height:[0-9.]+px\)\]:hidden/);
    expect(room.className).not.toMatch(/data-part=stats|data-part=profile/);
    expect(room).toHaveClass("max-md:has-[>:empty]:hidden");
    // The cards' own room: they shrink and lose the Remix row, never the carousel itself.
    const tight = screen.getByTestId("remixes").parentElement!.className;
    expect(tight).not.toMatch(/px\)\]:hidden/);
    expect(tight).toContain("[@container_home-room_(max-height:271.98px)]:[--remix-card-w:clamp(88px,");
  });

  it("with the figures: compact under 530 of page (348 held + 182), the tops to 8 under 466, step 5 under 446", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE, ...REMIXES })} />);
    const { guide, room, face } = parts();
    const rules = compactAt("529.98px", "465.98px", "445.98px");
    expect(guide).toHaveClass(...rules.guide);
    expect(room).toHaveClass(...rules.room);
    expect(guide.className).not.toMatch(/skill-line\]\]:hidden/);
    // Keyed on the page container (`home-page`), which the page is on a phone.
    expect(document.querySelector('[data-part="page"]')).toHaveClass("max-md:[container-type:size]", "max-md:[container-name:home-page]");
    // The picture in the row never gives way for height (only for width).
    expect(face!.className).not.toMatch(/max-height/);
  });

  it("with the picture, no figures: the greeting stays; compact under 581, the picture goes under 517, then 453, 433", () => {
    render(<HomeScreen {...props({ face: FACE, ...REMIXES })} />);
    const { guide, room, face, head } = parts();
    const rules = compactAt("580.98px", "452.98px", "432.98px");
    expect(guide).toHaveClass(...rules.guide);
    expect(room).toHaveClass(...rules.room);
    expect(face).toHaveClass("max-md:[@container_home-page_(max-height:516.98px)]:hidden");
    // The greeting is drawn, takes its own 16 back when the picture gives way, and 8 at step 4.
    expect(head.className).not.toMatch(/sr-only/);
    expect(head).toHaveClass(`${q("516.98px")}:mt-4`, `${q("452.98px")}:mt-2!`);
  });

  it("neither picture nor figures: the greeting stays; compact under 517, then 453, 433", () => {
    render(<HomeScreen {...props({ ...REMIXES })} />);
    const { guide, room, face, head } = parts();
    expect(face).toBeNull();
    const rules = compactAt("516.98px", "452.98px", "432.98px");
    expect(guide).toHaveClass(...rules.guide);
    expect(room).toHaveClass(...rules.room);
    expect(head).toHaveClass("mt-4", `${q("452.98px")}:mt-2!`);
    expect(head.className).not.toMatch(/sr-only/);
  });

  it("the parts the steps reach are marked: each row and its second line; the stage tabs (step 5's 32)", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE, ...REMIXES })} />);
    const rows = document.querySelectorAll('[data-part="skill-row"]');
    expect(rows.length).toBe(3);
    for (const row of rows) {
      expect(row).toHaveClass("min-h-[60px]", "py-2");
      expect(row.querySelectorAll('[data-part="skill-line"]')).toHaveLength(1);
    }
    const tabs = screen.getByRole("group", { name: "Stage" });
    expect(tabs).toHaveAttribute("data-part", "skill-bar");
    expect(tabs).toHaveClass("h-10");
  });

  it("an armed skill's card: its promise line and its hint are lines too, its back button the bar", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE, activeSkill: "hooks", ...REMIXES })} />);
    const lines = [...document.querySelectorAll('[data-part="skill-guide"] [data-part="skill-line"]')].map((l) => l.textContent);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe("Or type your own topic below.");
    expect(screen.getByRole("button", { name: "All skills" })).toHaveAttribute("data-part", "skill-bar");
  });

  it("the first run: none of it (its page and its thresholds are its own)", () => {
    render(<HomeScreen {...props({ stats: STATS, face: FACE, firstRun: { face: <span />, status: <span>Building</span>, card: <div /> } })} />);
    const guide = document.querySelector<HTMLElement>('[data-part="skill-guide"]')!;
    expect(guide.className).not.toMatch(/home-page/);
    expect(document.querySelector('[data-part="head"]')!.className).not.toMatch(/sr-only|home-page/);
  });

  it("no stats: no `profile` part, the same markup with null figures as with none given; the picture its own part above the greeting", () => {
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
