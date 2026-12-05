/** @vitest-environment happy-dom */

/**
 * HomeScreen — Home as drawn (spec 2026-11-23 §3, refined 2026-12-04: the field docked, the skill
 * chips above it, the money in the line under the greeting), rendered for real. Every value comes in
 * as a prop, so nothing is stubbed; the field is a plain slot.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { useState } from "react";

import { MenuButton } from "@/components/shell/menu-button";

import { HomeScreen, type HomeMoney, type HomeRecentRow, type HomeScreenProps, type HomeSkillId } from "../home-screen";
import { SKILL_STARTERS } from "../skill-chips";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/**
 * Home places its chips by `(min-width: 768px)`: in the dock from md up, under the greeting on a
 * phone. happy-dom's window is 1024 wide, so a test sees the desk unless it says otherwise; this says
 * so either way, for the tests that are about where the chips are.
 */
function atWidth(wide: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === "(min-width: 768px)" ? wide : false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

const RECENT = [
  { id: "t1", title: "Meal prep for busy students", when: "2h ago" },
  { id: "t2", title: "Fake a $10M camera move", when: "1d ago" },
  { id: "t3", title: "Morning routine, no cuts", when: null },
];

function props(over: Partial<HomeScreenProps> = {}): HomeScreenProps {
  return {
    greeting: "Good morning, Nia.",
    // The drawer's opener as a container passes it; given a face, since a screen test has no shell.
    opener: <MenuButton variant="picture" face={{ picture: null, initials: "NL" }} />,
    credits: 30,
    field: <div data-testid="slot" />,
    activeSkill: null,
    onPickSkill: vi.fn(),
    onClearSkill: vi.fn(),
    onFill: vi.fn(),
    onUpload: vi.fn(),
    recent: RECENT,
    onOpenThread: vi.fn(),
    recentOnDesktop: false,
    onMore: vi.fn(),
    ...over,
  };
}

const renderHome = (over: Partial<HomeScreenProps> = {}) => {
  const p = props(over);
  render(<HomeScreen {...p} />);
  return p;
};

const CHIPS = ["Simulate", "Hooks", "Script", "Remix", "More"];
/** The stages on a phone's Home and in New chat (owner 2026-12-05): each one's skills, as rows. */
const STAGES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["Find what works", ["Explore", "Remix", "My account"]],
  ["Plan a video", ["Ideas", "Hooks", "Script"]],
  ["Before you post", ["Simulate"]],
];
const guideOf = () => screen.getByRole("region", { name: "Skills" });
const stepOf = (name: string) => within(screen.getByRole("group", { name: "Stage" })).getByRole("button", { name });
/** The rows the card shows, by name, for the stage on screen. */
const rowsOf = (stage: string) => within(screen.getByRole("list", { name: stage })).getAllByRole("button").map((b) => b.textContent);
/** Every stage's rows, stepping through the switch. */
const everyStage = () =>
  STAGES.map(([name]) => {
    fireEvent.click(stepOf(name));
    return [name, within(screen.getByRole("list", { name })).getAllByRole("button").map((b) => accessibleName(b))] as const;
  });
const accessibleName = (el: HTMLElement) =>
  (el.getAttribute("aria-labelledby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();
const recentSection = () => screen.getByRole("heading", { name: "Recent" }).closest("section");
const chipList = () => screen.getByRole("list", { name: "Skills" });
const dockOf = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-part="dock"]')!;

describe("HomeScreen — greeting and field", () => {
  it("the greeting is the page's only h1", () => {
    renderHome({ greeting: "Good evening." });
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Good evening.");
  });

  it("renders the field once, in a dock docked at the bottom of the screen (owner 2026-12-04)", () => {
    const { container } = render(<HomeScreen {...props()} />);
    expect(screen.getAllByTestId("slot")).toHaveLength(1);
    const dock = dockOf(container);
    expect(dock).toContainElement(screen.getByTestId("slot"));
    expect(dock).toHaveClass("sticky", "bottom-0", "bg-background", "pb-[30px]", "md:pb-[24px]");
    // The page above it grows, so the dock sits at the bottom of the screen when the page is short.
    const page = container.querySelector<HTMLElement>('[data-part="page"]')!;
    expect(page).toHaveClass("flex-1");
    expect(page.compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page).not.toContainElement(screen.getByTestId("slot"));
  });
});

describe("HomeScreen — the skill chips (owner 2026-12-04: they replaced the cards)", () => {
  beforeEach(() => atWidth(true));

  it("lists Simulate, Hooks, Script, Remix and More, in that order, in the dock directly above the field (md up)", () => {
    const { container } = render(<HomeScreen {...props()} />);
    const list = chipList();
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual(CHIPS);
    expect(dockOf(container)).toContainElement(list);
    expect(list.compareDocumentPosition(screen.getByTestId("slot")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // One row that scrolls sideways on a phone; it never wraps.
    expect(list).toHaveClass("overflow-x-auto");
    expect(list).not.toHaveClass("flex-wrap");
  });

  it("no cards and no 'More skills' line any more", () => {
    renderHome();
    expect(screen.queryByRole("button", { name: "More skills" })).toBeNull();
    expect(screen.queryByText("See how your audience reacts")).toBeNull();
  });

  it("a tap on a chip picks its skill", () => {
    const p = renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Remix" }));
    expect(p.onPickSkill).toHaveBeenCalledWith("remix");
    fireEvent.click(screen.getByRole("button", { name: "Simulate" }));
    expect(p.onPickSkill).toHaveBeenLastCalledWith("test");
  });

  it("the armed skill's chip is pressed; a tap on it goes back to plain chat; the others switch", () => {
    const p = renderHome({ activeSkill: "hooks" });
    expect(screen.getByRole("button", { name: "Hooks" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Script" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Hooks" }));
    expect(p.onClearSkill).toHaveBeenCalledTimes(1);
    expect(p.onPickSkill).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Script" }));
    expect(p.onPickSkill).toHaveBeenCalledWith("script");
  });

  it("More opens the More sheet (a dialog)", () => {
    const p = renderHome();
    const more = screen.getByRole("button", { name: "More" });
    expect(more).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(more);
    expect(p.onMore).toHaveBeenCalledTimes(1);
  });

  it("Edit is a chip only for an account the editor is open to", () => {
    renderHome();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    cleanup();
    renderHome({ editOpen: true });
    expect(within(chipList()).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Simulate",
      "Hooks",
      "Script",
      "Remix",
      "Edit",
      "More",
    ]);
  });

  it("the chips stay while a skill is armed, and so does Recent", () => {
    renderHome({ activeSkill: "script" });
    for (const name of CHIPS) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Recent", level: 2 })).toBeInTheDocument();
  });

  it("while the '/' list is open over the field the chips and starters step aside; the field stays", () => {
    renderHome({ activeSkill: "hooks", slashOpen: true });
    expect(screen.queryByRole("list", { name: "Skills" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Starters" })).toBeNull();
    expect(screen.getByTestId("slot")).toBeInTheDocument();
  });

  it("the dock's content is the field's 720 column, centred", () => {
    renderHome();
    expect(chipList().parentElement).toHaveClass("mx-auto", "w-full", "max-w-[720px]");
  });
});

describe("HomeScreen — on a phone (owner 2026-12-05: the skills as one card under the greeting, the dock the field alone)", () => {
  beforeEach(() => atWidth(false));

  const following = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("one card under the greeting, before the carousel and Recent: three numbered steps, step 1 on; no More; the dock holds the field alone", () => {
    const { container } = render(<HomeScreen {...props({ remixes: <div data-testid="carousel" /> })} />);
    const guide = guideOf();
    expect(container.querySelector('[data-part="page"]')).toContainElement(guide);
    expect(following(screen.getByRole("heading", { level: 1 }), guide)).toBe(true);
    expect(following(guide, screen.getByTestId("carousel"))).toBe(true);
    expect(following(guide, screen.getByRole("heading", { name: "Recent" }))).toBe(true);
    // The steps: named in full, drawn short and numbered.
    const steps = within(screen.getByRole("group", { name: "Stage" })).getAllByRole("button");
    expect(steps.map((b) => b.getAttribute("aria-label"))).toEqual(STAGES.map(([name]) => name));
    expect(steps.map((b) => b.textContent)).toEqual(["1Find", "2Plan", "3Post"]);
    expect(stepOf("Find what works")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(dockOf(container)).toContainElement(screen.getByTestId("slot"));
    expect(dockOf(container).querySelector("button")).toBeNull();
    expect(screen.queryByRole("list", { name: "Skills" })).toBeNull();
  });

  it("every skill is a row in its stage, named and described by what it does (nothing needs a tap to be understood)", () => {
    renderHome();
    expect(everyStage()).toEqual(STAGES.map(([name, skills]) => [name, skills]));
    fireEvent.click(stepOf("Find what works"));
    expect(screen.getByRole("button", { name: "Explore" })).toHaveAccessibleDescription("Find outliers in your niche");
    expect(screen.getByRole("button", { name: "My account" })).toHaveAccessibleDescription("See what works on your account");
  });

  it("Edit is in Before you post only for an account the editor is open to", () => {
    renderHome({ editOpen: true });
    fireEvent.click(stepOf("Before you post"));
    expect(rowsOf("Before you post")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Edit" })).toHaveAccessibleDescription("Turn a raw take into a video");
  });

  it("a row arms its skill, the ones More used to hide too", () => {
    const p = renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Explore" }));
    expect(p.onPickSkill).toHaveBeenCalledWith("explore");
    fireEvent.click(stepOf("Plan a video"));
    fireEvent.click(screen.getByRole("button", { name: "Ideas" }));
    expect(p.onPickSkill).toHaveBeenLastCalledWith("idea");
  });

  it("armed, the card is that skill in place: what it does, its starters, a hint; a starter fills", () => {
    const p = props({ activeSkill: "hooks" });
    const { container } = render(<HomeScreen {...p} />);
    const guide = screen.getByRole("region", { name: "Hooks" });
    expect(within(guide).getByRole("heading", { level: 2, name: "Hooks" })).toBeInTheDocument();
    expect(within(guide).getByText("Write scroll-stopping openings")).toBeInTheDocument();
    expect(within(guide).getByText("Or type your own topic below.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Stage" })).toBeNull();
    expect(dockOf(container)).not.toContainElement(guide);
    fireEvent.click(within(screen.getByRole("list", { name: "Starters" })).getAllByRole("button")[0]!);
    expect(p.onFill).toHaveBeenCalledWith(SKILL_STARTERS.hooks![0]!.label);
  });

  it("All skills disarms, and the card comes back on the stage the skill is in", () => {
    const p = props({ activeSkill: "script" });
    const { rerender } = render(<HomeScreen {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "All skills" }));
    expect(p.onClearSkill).toHaveBeenCalledTimes(1);
    rerender(<HomeScreen {...p} activeSkill={null} />);
    expect(stepOf("Plan a video")).toHaveAttribute("aria-pressed", "true");
    expect(rowsOf("Plan a video")).toHaveLength(3);
  });

  it("the card follows the armed skill: armed elsewhere (the Skills menu) and cleared by the field's ×, it comes back on that skill's step", () => {
    const p = props();
    const { rerender } = render(<HomeScreen {...p} />);
    expect(stepOf("Find what works")).toHaveAttribute("aria-pressed", "true");
    rerender(<HomeScreen {...p} activeSkill="test" />);
    expect(screen.getByRole("region", { name: "Simulate" })).toBeInTheDocument();
    rerender(<HomeScreen {...p} activeSkill={null} />);
    expect(stepOf("Before you post")).toHaveAttribute("aria-pressed", "true");
  });

  /** Home as the composer holds it: a row arms, Back disarms. */
  function Armable() {
    const [active, setActive] = useState<HomeSkillId | null>(null);
    return <HomeScreen {...props()} activeSkill={active} onPickSkill={setActive} onClearSkill={() => setActive(null)} />;
  }

  it("All skills hands its focus to the step the card comes back on (a pick leaves focus to the field's own rule)", () => {
    render(<Armable />);
    fireEvent.click(stepOf("Plan a video"));
    fireEvent.click(screen.getByRole("button", { name: "Hooks" }));
    // The card takes no focus on a pick: the field moves it to its next step (thread-field.tsx).
    expect(screen.getByRole("button", { name: "All skills" })).not.toHaveFocus();
    const back = screen.getByRole("button", { name: "All skills" });
    back.focus();
    fireEvent.click(back);
    expect(stepOf("Plan a video")).toHaveFocus();
  });

  it("a skill armed from elsewhere leaves focus where it is (the field keeps it)", () => {
    const p = props({ field: <button type="button">the field</button> });
    const { rerender } = render(<HomeScreen {...p} />);
    const field = screen.getByRole("button", { name: "the field" });
    field.focus();
    rerender(<HomeScreen {...p} activeSkill="hooks" />);
    expect(field).toHaveFocus();
  });

  it("My account says what it does and that it reads the connected account: nothing to type, no starters", () => {
    renderHome({ activeSkill: "account" });
    const guide = screen.getByRole("region", { name: "My account" });
    expect(within(guide).getByText("See what works on your account")).toBeInTheDocument();
    expect(within(guide).getByText("It reads your connected account when you send.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Starters" })).toBeNull();
  });

  it("the '/' list opens over the field, far from the card: it stays", () => {
    renderHome({ activeSkill: "hooks", slashOpen: true });
    expect(screen.getByRole("region", { name: "Hooks" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Starters" })).toBeInTheDocument();
  });
});

describe("HomeScreen — starters (owner 2026-12-04)", () => {
  beforeEach(() => atWidth(true));

  it("plain chat: no starters", () => {
    renderHome();
    expect(screen.queryByRole("list", { name: "Starters" })).toBeNull();
  });

  it("Hooks armed: its three starters above the chips; a tap fills the field with the words", () => {
    const p = renderHome({ activeSkill: "hooks" });
    const list = screen.getByRole("list", { name: "Starters" });
    const rows = within(list).getAllByRole("button");
    expect(rows.map((b) => b.textContent)).toEqual(SKILL_STARTERS.hooks!.map((s) => s.label));
    expect(list.compareDocumentPosition(chipList()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(rows[1]!);
    expect(p.onFill).toHaveBeenCalledWith(SKILL_STARTERS.hooks![1]!.label);
    // Nothing is sent from a starter: it fills, the creator sends.
    expect(p.onPickSkill).not.toHaveBeenCalled();
  });

  it("Simulate armed: one starter that opens the video picker", () => {
    const p = renderHome({ activeSkill: "test" });
    fireEvent.click(within(screen.getByRole("list", { name: "Starters" })).getByRole("button", { name: "Upload a video to simulate" }));
    expect(p.onUpload).toHaveBeenCalledTimes(1);
    expect(p.onFill).not.toHaveBeenCalled();
  });

  it("Remix armed: a link to proven videos in Discover", () => {
    renderHome({ activeSkill: "remix" });
    const link = within(screen.getByRole("list", { name: "Starters" })).getByRole("link", { name: "Browse proven videos in Discover" });
    expect(link).toHaveAttribute("href", "/feed");
  });

  it("Edit armed: one starter that opens the picker again (its chip opens it in the tap)", () => {
    const p = renderHome({ activeSkill: "edit", editOpen: true });
    fireEvent.click(within(screen.getByRole("list", { name: "Starters" })).getByRole("button", { name: "Choose a raw take to edit" }));
    expect(p.onUpload).toHaveBeenCalledTimes(1);
  });

  it("Ideas and Explore, armed from the field's Skills menu, get their panel and starters above the row too", () => {
    const p = renderHome({ activeSkill: "explore" });
    const rows = within(screen.getByRole("list", { name: "Starters" })).getAllByRole("button");
    expect(rows.map((b) => b.textContent)).toEqual(SKILL_STARTERS.explore!.map((s) => s.label));
    fireEvent.click(rows[0]!);
    expect(p.onFill).toHaveBeenCalledWith("Budget cooking");
    // No chip of its own in the desk's row: none pressed.
    expect(within(chipList()).queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });
});

describe("HomeScreen — Recent", () => {
  it("has a heading, a link to Library and one row per chat", () => {
    const p = renderHome();
    expect(screen.getByRole("heading", { name: "Recent", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");

    // Named for the title alone (so "tap Meal prep…" finds it); the time is inside, as its description.
    const row = screen.getByRole("button", { name: "Meal prep for busy students" });
    expect(row).toHaveTextContent("2h ago");
    expect(row).toHaveAccessibleDescription("2h ago");
    fireEvent.click(row);
    expect(p.onOpenThread).toHaveBeenCalledWith("t1");

    const list = within(recentSection()!).getAllByRole("listitem");
    expect(list).toHaveLength(3);
  });

  it("is already in the summary row's shape: as tall, the plain chat mark as its tile, the time as its second line (fix round 1)", () => {
    renderHome();
    const row = screen.getByRole("button", { name: "Meal prep for busy students" });
    expect(row).toHaveClass("min-h-[72px]");
    const mark = row.querySelector('[data-part="mark"]');
    expect(mark).toHaveAttribute("data-kind", "chat");
    expect(mark).toHaveAttribute("aria-hidden");
    expect(mark).toHaveClass("w-[42px]", "h-14");
    expect(mark).not.toHaveClass("md:w-11");
    // The time under the title, not at the right.
    const time = screen.getByText("2h ago");
    expect(time).toHaveClass("text-meta", "text-foreground-secondary");
    expect(time.previousElementSibling).toHaveTextContent("Meal prep for busy students");
    expect(row.closest("li")?.querySelector("[data-gauge]")).toBeNull();
  });

  it("a row without a summary and one with it carry the same height class", () => {
    const summed: HomeRecentRow = {
      id: "t9",
      title: "Hook formats, the $400 test",
      when: null,
      summary: { tile: { lead: "hooks", frame: null, still: null }, line: "3 hooks · simulated 2h ago", gauge: null },
    };
    renderHome({ recent: [RECENT[0]!, summed] });
    const plain = screen.getByRole("button", { name: "Meal prep for busy students" });
    const withSummary = screen.getByRole("button", { name: "Hook formats, the $400 test" });
    expect(plain.className).toBe(withSummary.className);
    expect(plain.closest("li")!.className).toBe(withSummary.closest("li")!.className);
  });

  it("a row with no time shows only its title", () => {
    renderHome();
    const row = screen.getByRole("button", { name: "Morning routine, no cuts" });
    expect(row).toHaveTextContent(/^Morning routine, no cuts$/);
    expect(row).not.toHaveAttribute("aria-describedby");
  });

  it("with no chats there is no Recent and no Library link", () => {
    renderHome({ recent: [] });
    expect(screen.queryByRole("heading", { name: "Recent" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Library" })).not.toBeInTheDocument();
  });

  it("is hidden from md up while the sidebar lists the same chats", () => {
    renderHome({ recentOnDesktop: false });
    expect(recentSection()).toHaveClass("md:hidden");
  });

  it("shows from md up while the sidebar is the rail", () => {
    renderHome({ recentOnDesktop: true });
    expect(recentSection()).not.toHaveClass("md:hidden");
  });
});

describe("HomeScreen — Recent from Library's summary (Library plan, Task 7)", () => {
  // As Library draws a chat (its tile, its line, its gauge), at Home's sizes.
  const SUMMED: HomeRecentRow[] = [
    {
      id: "t1",
      title: "Meal prep for busy students",
      when: null,
      summary: {
        tile: { lead: "hooks", frame: null, still: null },
        line: "3 hooks · simulated 2h ago",
        gauge: { number: 66, describes: "66% would stop to watch", href: "/simulation/hook/t1/k1" },
      },
    },
    {
      id: "t2",
      title: "Fake a $10M camera move",
      when: null,
      summary: {
        tile: { lead: "video", frame: "/frames/0.jpg", still: null },
        line: "Video · simulated 5h ago",
        gauge: { number: 38, describes: "38% watch to the end", href: "/simulation/a1" },
      },
    },
    {
      id: "t3",
      title: "Morning routine, no cuts",
      when: null,
      summary: { tile: { lead: "script", frame: null, still: null }, line: "Script · 1d ago", gauge: null },
    },
  ];
  const rowOf = (name: string) => screen.getByRole("button", { name });
  const itemOf = (name: string) => rowOf(name).closest("li")!;

  it("a row is one button named by the title and described by its line", () => {
    const p = renderHome({ recent: SUMMED });
    const row = rowOf("Meal prep for busy students");
    expect(row).toHaveAccessibleDescription("3 hooks · simulated 2h ago");
    expect(row).toHaveTextContent("3 hooks · simulated 2h ago");
    // No time at the right: the line carries it.
    expect(row).not.toHaveTextContent(/ago.*ago/);
    fireEvent.click(row);
    expect(p.onOpenThread).toHaveBeenCalledWith("t1");
    expect(within(recentSection()!).getAllByRole("listitem")).toHaveLength(3);
  });

  it("is at least 72 tall: the tile and two lines", () => {
    renderHome({ recent: SUMMED });
    expect(rowOf("Meal prep for busy students")).toHaveClass("min-h-[72px]");
  });

  it("the tile is the mark of what the chat holds, 42 × 56 at every width", () => {
    renderHome({ recent: SUMMED });
    const mark = itemOf("Meal prep for busy students").querySelector('[data-part="mark"]');
    expect(mark).toHaveAttribute("data-kind", "hooks");
    expect(mark).toHaveAttribute("aria-hidden");
    expect(mark).toHaveClass("w-[42px]", "h-14");
    // Not the Library table's 44 × 58.
    expect(mark).not.toHaveClass("md:w-11");
    expect(mark).not.toHaveClass("md:h-[58px]");
    expect(itemOf("Morning routine, no cuts").querySelector('[data-part="mark"]')).toHaveAttribute("data-kind", "script");
  });

  it("a video's tile is its picture, decorative", () => {
    renderHome({ recent: SUMMED });
    const thumb = itemOf("Fake a $10M camera move").querySelector('[data-part="thumb"]');
    expect(thumb).toHaveAttribute("aria-hidden");
    expect(thumb?.querySelector("img")).toHaveAttribute("src", "/frames/0.jpg");
    expect(thumb).toHaveClass("w-[42px]", "h-14");
    expect(thumb).not.toHaveClass("md:w-11");
  });

  it("a simulated chat has its gauge, 40 wide: a link to its result, outside the row's button", () => {
    const p = renderHome({ recent: SUMMED });
    const link = screen.getByRole("link", { name: "Open the result: Meal prep for busy students" });
    expect(link).toHaveAttribute("href", "/simulation/hook/t1/k1");
    expect(link).toHaveAccessibleDescription("66% would stop to watch");
    expect(link).toHaveTextContent("66");
    expect(link).toHaveStyle({ width: "40px", height: "40px" });
    expect(rowOf("Meal prep for busy students").contains(link)).toBe(false);
    expect(itemOf("Meal prep for busy students").contains(link)).toBe(true);
    fireEvent.click(link);
    expect(p.onOpenThread).not.toHaveBeenCalled();

    expect(screen.getByRole("link", { name: "Open the result: Fake a $10M camera move" })).toHaveAccessibleDescription(
      "38% watch to the end",
    );
  });

  it("a chat with nothing simulated has no gauge", () => {
    renderHome({ recent: SUMMED });
    expect(itemOf("Morning routine, no cuts").querySelector("[data-gauge]")).toBeNull();
    expect(within(itemOf("Morning routine, no cuts")).queryByRole("link")).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(<HomeScreen {...props({ recent: SUMMED })} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("HomeScreen — the phone's top row", () => {
  const opener = () => screen.getByRole("button", { name: "Open menu" });
  const openerSlot = () => opener().closest<HTMLElement>('[data-part="opener"]')!;

  it("the opener is the phone row's first child: Open menu, not a link to You", () => {
    renderHome();
    expect(opener()).toHaveTextContent("NL");
    expect(openerSlot()).toHaveClass("flex", "shrink-0", "md:hidden");
    // First in the band's row, where the picture link to You was.
    expect(openerSlot().parentElement).toHaveClass("h-[var(--mobile-nav-band)]");
    expect(openerSlot().parentElement!.firstElementChild).toBe(openerSlot());
    // Profile ("You" until 2026-12-05) is a row in the drawer now: no link to it on Home, by either name.
    expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
    expect(screen.queryByRole("link", { name: "You" })).toBeNull();
    expect(document.querySelector('a[href="/profile"], a[href="/you"]')).toBeNull();
  });

  it("without an opener the credits stay at the right", () => {
    const { container } = render(<HomeScreen {...props({ opener: undefined })} />);
    expect(container.querySelector('[data-part="opener"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
    const credits = container.querySelector<HTMLElement>('[data-part="credits"]')!;
    expect(credits).toHaveClass("ml-auto");
    // Alone in the row, and still pushed to its right end.
    expect(credits.parentElement!.children).toHaveLength(1);
    cleanup();
    // With the opener, the same badge: the opener at the left, the credits at the right.
    renderHome();
    const shown = document.querySelector<HTMLElement>('[data-part="credits"]')!;
    expect(shown).toHaveClass("ml-auto");
    expect(shown.previousElementSibling).toBe(openerSlot());
  });

  it.each([
    [30, "30 credits"],
    [1, "1 credit"],
    [0, "0 credits"],
  ])("credits %i read %s", (credits, label) => {
    renderHome({ credits });
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("an unlimited plan (or a balance still loading) shows no pill", () => {
    const { container } = render(<HomeScreen {...props({ credits: null })} />);
    expect(container.querySelector('[data-part="credits"]')).toBeNull();
    expect(screen.queryByText(/credits?$/)).not.toBeInTheDocument();
  });

  it("the row is the phone's only (the sidebar has the account from md up)", () => {
    renderHome();
    const row = openerSlot().parentElement;
    expect(row).toHaveClass("md:hidden");
  });
});

describe("HomeScreen — Recent is not stretched across a wide page (A9)", () => {
  it("from md up it is capped at the field's width and centred", () => {
    renderHome({ recentOnDesktop: true });
    expect(recentSection()).toHaveClass("md:mx-auto", "md:w-full", "md:max-w-[720px]");
  });
});

describe("HomeScreen — the money, in the line under the greeting (owner 2026-12-04; data rules 18 and 24)", () => {
  const shown = (amount: string | null): HomeMoney => ({ state: "shown", amount, goal: "$65k" });
  const MONEY = shown("$0");
  const LOADING: HomeMoney = { state: "loading" };
  const FACE = { picture: null, initials: "NL", platform: "tiktok" as const, handle: "nia.cooks" };
  const moneyLink = () => screen.getByRole("link", { name: "Money made: $0 of $65k" });
  const identity = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-part="identity"]');

  it("is one link to Earn, named Money made: $0 of $65k, reading '$0 of $65k earned' and a chevron; no rate", () => {
    renderHome({ money: MONEY });
    const link = moneyLink();
    expect(link).toHaveAttribute("href", "/earn");
    expect(link.textContent?.replace(/\u00a0/g, " ")).toBe("$0 of $65k earned");
    expect(link.textContent).not.toMatch(/Earn |%/);
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden");
    expect(within(link).queryAllByRole("link")).toHaveLength(0);
  });

  it("is no card any more: no surface, no 48-tall row", () => {
    renderHome({ money: MONEY });
    expect(moneyLink()).not.toHaveClass("bg-surface", "h-12", "rounded-2xl");
  });

  it("says the amount it is given, against the goal", () => {
    renderHome({ money: shown("$1,240.50") });
    const link = screen.getByRole("link", { name: "Money made: $1,240.50 of $65k" });
    expect(within(link).getByText("$1,240.50")).toHaveClass("font-[560]", "text-foreground");
  });

  it("sits in the line under the greeting, after the handle, with a dot between", () => {
    const { container } = render(<HomeScreen {...props({ money: MONEY, face: FACE })} />);
    const line = identity(container)!;
    expect(screen.getByRole("heading", { level: 1 }).nextElementSibling).toBe(line);
    expect(line).toHaveTextContent(/^@nia\.cooks·\$0.of \$65k earned$/);
    const handle = line.querySelector('[data-part="handle"]')!;
    expect(handle.compareDocumentPosition(moneyLink()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no handle: the money alone in the line", () => {
    const { container } = render(<HomeScreen {...props({ money: MONEY })} />);
    const line = identity(container)!;
    expect(line.querySelector('[data-part="handle"]')).toBeNull();
    expect(line).toContainElement(moneyLink());
    expect(line.textContent).not.toContain("·");
  });

  it("ink only: nothing coral or green in the line", () => {
    const { container } = render(<HomeScreen {...props({ money: MONEY, face: FACE })} />);
    const line = identity(container)!;
    for (const el of [line, ...line.querySelectorAll("*")]) {
      expect(el.getAttribute("class") ?? "").not.toMatch(/accent|coral|green|emerald|success/);
    }
  });

  // Ruling 24c: an enrolled creator whose number could not be read is not told "$0".
  it("with no amount (it could not be read): the goal alone; named Money made. Goal $65k", () => {
    renderHome({ money: shown(null) });
    const link = screen.getByRole("link", { name: "Money made. Goal $65k" });
    expect(link).toHaveAttribute("href", "/earn");
    expect(link).toHaveTextContent(/^Goal \$65k$/);
    expect(link.textContent).not.toContain("$0");
  });

  it.each<[string, Partial<HomeScreenProps>]>([
    ["loading", { money: LOADING }],
    ["nothing passed", {}],
    ["null", { money: null }],
  ])("%s: no money in the line; the handle alone", (_name, over) => {
    const { container } = render(<HomeScreen {...props({ ...over, face: FACE })} />);
    expect(screen.queryByRole("link", { name: /^Money made/ })).toBeNull();
    expect(identity(container)).toHaveTextContent(/^@nia\.cooks$/);
  });

  it("loading with no handle: no line at all", () => {
    const { container } = render(<HomeScreen {...props({ money: LOADING })} />);
    expect(identity(container)).toBeNull();
  });

  it("stays while a skill is armed", () => {
    renderHome({ money: MONEY, activeSkill: "hooks" });
    expect(moneyLink()).toBeInTheDocument();
  });

  it("has no axe violations: shown, with no amount, or loading", async () => {
    for (const money of [MONEY, shown(null), LOADING]) {
      const { container } = render(<HomeScreen {...props({ money, face: FACE, recent: [] })} />);
      // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
      expect(await axe(container)).toHaveNoViolations();
      cleanup();
    }
  });
});

describe("HomeScreen — order", () => {
  it("reads top row, greeting, money, carousel, Recent, then the dock: chips, field", () => {
    renderHome({ money: { state: "shown", amount: "$0", goal: "$65k" }, remixes: <div data-testid="carousel" /> });
    const order = [
      screen.getByRole("button", { name: "Open menu" }),
      screen.getByRole("heading", { level: 1 }),
      screen.getByRole("link", { name: "Money made: $0 of $65k" }),
      screen.getByTestId("carousel"),
      screen.getByRole("heading", { name: "Recent" }),
      chipList(),
      screen.getByTestId("slot"),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe("HomeScreen — the creator's face (owner 2026-11-26)", () => {
  it("draws the picture above the greeting with the platform's mark, and the handle with its logo", () => {
    const { container } = render(
      <HomeScreen {...props({ face: { picture: "https://example.test/nia.jpg", initials: "NL", platform: "tiktok", handle: "nia.cooks" } })} />,
    );
    expect(container.querySelector('[data-part="face"] [data-platform-badge="tiktok"]')).not.toBeNull();
    const handle = container.querySelector('[data-part="handle"]') as HTMLElement;
    expect(handle).toHaveTextContent("@nia.cooks");
    expect(handle.querySelector('[data-platform-logo="tiktok"]')).not.toBeNull();
  });

  it("no face: nothing of it", () => {
    const { container } = render(<HomeScreen {...props()} />);
    expect(container.querySelector('[data-part="face"]')).toBeNull();
    expect(container.querySelector('[data-part="handle"]')).toBeNull();
  });
});

describe("HomeScreen — New chat (owner 2026-11-26: an empty chat, not Home; refined 2026-12-04)", () => {
  const money: HomeMoney = { state: "shown", amount: "$0", goal: "$65k" };

  it("draws a heading, every skill by stage and the field; no greeting, money, carousel or Recent", () => {
    const { container } = render(
      <HomeScreen {...props({ mode: "chat", money, remixes: <div data-testid="carousel" />, recentOnDesktop: true })} />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "What are we making?" })).toBeInTheDocument();
    expect(screen.queryByText("Good morning, Nia.")).toBeNull();
    expect(container.querySelector('[data-part="money"]')).toBeNull();
    expect(screen.queryByTestId("carousel")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Recent" })).toBeNull();
    expect(screen.getByTestId("slot")).toBeInTheDocument();
    // The phone's card here, at every width (owner 2026-12-05); no More.
    expect(guideOf()).toBeInTheDocument();
    expect(everyStage()).toEqual(STAGES.map(([name, skills]) => [name, skills]));
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  it("a chip picks its skill", () => {
    const p = renderHome({ mode: "chat" });
    fireEvent.click(stepOf("Plan a video"));
    fireEvent.click(screen.getByRole("button", { name: "Hooks" }));
    expect(p.onPickSkill).toHaveBeenCalledWith("hooks");
    fireEvent.click(screen.getByRole("button", { name: "Ideas" }));
    expect(p.onPickSkill).toHaveBeenLastCalledWith("idea");
  });

  it("Edit is a row only for an account the editor is open to", () => {
    renderHome({ mode: "chat", editOpen: true });
    fireEvent.click(stepOf("Before you post"));
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    cleanup();
    renderHome({ mode: "chat" });
    fireEvent.click(stepOf("Before you post"));
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("with a skill armed, the card is that skill, in the middle of the page", () => {
    const { container } = render(<HomeScreen {...props({ mode: "chat", activeSkill: "script" })} />);
    const guide = screen.getByRole("region", { name: "Script" });
    expect(within(guide).getByRole("list", { name: "Starters" })).toBeInTheDocument();
    expect(dockOf(container)).not.toContainElement(guide);
  });

  it("the field is docked at the bottom, as inside a thread (owner 2026-11-27)", () => {
    const { container } = render(<HomeScreen {...props({ mode: "chat" })} />);
    const dock = dockOf(container);
    expect(dock).toContainElement(screen.getByTestId("slot"));
    expect(dock).toHaveClass("sticky", "bottom-0", "bg-background", "pb-[30px]", "md:pb-[24px]");
    // The dock comes after the heading and the chips: the last thing on the page.
    const heading = screen.getByRole("heading", { level: 1, name: "What are we making?" });
    expect(heading.compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dock.querySelector('[data-part="skill-guide"]')).toBeNull();
  });

  it("while the '/' list is open the card steps aside", () => {
    const { container } = render(<HomeScreen {...props({ mode: "chat", slashOpen: true })} />);
    expect(container.querySelector('[data-part="skill-guide"]')).toBeNull();
  });
});
