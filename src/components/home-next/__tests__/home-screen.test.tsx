/** @vitest-environment happy-dom */

/**
 * HomeScreen — Home as drawn (spec 2026-11-23 §3, refined 2026-12-04: the field docked, the skill
 * chips above it, the money in the line under the greeting), rendered for real. Every value comes in
 * as a prop, so nothing is stubbed; the field is a plain slot.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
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
    field: <div data-testid="slot" />,
    activeSkill: null,
    onPickSkill: vi.fn(),
    onClearSkill: vi.fn(),
    onFill: vi.fn(),
    onUpload: vi.fn(),
    recent: RECENT,
    onOpenThread: vi.fn(),
    recentOnDesktop: false,
    ...over,
  };
}

const renderHome = (over: Partial<HomeScreenProps> = {}) => {
  const p = props(over);
  render(<HomeScreen {...p} />);
  return p;
};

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
    // The Claude app's 8 at the phone's sides and foot (owner 2026-12-09); 16 and 24 from md up.
    expect(dock).toHaveClass("sticky", "bottom-0", "px-2", "pb-[8px]", "md:px-4", "md:pb-[24px]");
    // No ground and no fade (owner 2026-12-09): the page passes under the field and stays seen around
    // it, and a tap beside the field reaches the page; the field itself takes taps.
    expect(dock.className).not.toMatch(/\bbg-|before:/);
    expect(dock).toHaveClass("pointer-events-none");
    expect(screen.getByTestId("slot").parentElement).toHaveClass("pointer-events-auto");
    // The page above it grows, so the dock sits at the bottom of the screen when the page is short.
    const page = container.querySelector<HTMLElement>('[data-part="page"]')!;
    expect(page).toHaveClass("flex-1");
    expect(page.compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page).not.toContainElement(screen.getByTestId("slot"));
  });
});

describe("HomeScreen — the skills as one card under the greeting, the dock the field alone (owner 2026-12-05, every width)", () => {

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

  it.each([
    ["test", "Simulate"],
    ["remix", "Remix"],
  ] as const)("%s's hint says a TikTok or Instagram link works (both routes read either)", (skill, name) => {
    renderHome({ activeSkill: skill });
    const guide = screen.getByRole("region", { name });
    expect(within(guide).getByText("Or paste a TikTok or Instagram link below.")).toBeInTheDocument();
  });

  it("the '/' list opens over the field, far from the card: it stays", () => {
    renderHome({ activeSkill: "hooks", slashOpen: true });
    expect(screen.getByRole("region", { name: "Hooks" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Starters" })).toBeInTheDocument();
  });
});

describe("HomeScreen — the card from md up", () => {
  it("sits in the field's 720 column, centred, as the carousel and Recent do", () => {
    renderHome();
    expect(screen.getByRole("region", { name: "Skills" })).toHaveClass("md:mx-auto", "md:max-w-[720px]");
  });
});

describe("HomeScreen — an armed skill's starters, in the card", () => {
  it("plain chat: no starters", () => {
    renderHome();
    expect(screen.queryByRole("list", { name: "Starters" })).toBeNull();
  });

  it("Hooks: its three starters; a tap fills the field with the words and sends nothing", () => {
    const p = renderHome({ activeSkill: "hooks" });
    const rows = within(screen.getByRole("list", { name: "Starters" })).getAllByRole("button");
    expect(rows.map((b) => b.textContent)).toEqual(SKILL_STARTERS.hooks!.map((s) => s.label));
    fireEvent.click(rows[1]!);
    expect(p.onFill).toHaveBeenCalledWith(SKILL_STARTERS.hooks![1]!.label);
    expect(p.onPickSkill).not.toHaveBeenCalled();
  });

  it("Simulate: one starter that opens the video picker", () => {
    const p = renderHome({ activeSkill: "test" });
    fireEvent.click(within(screen.getByRole("list", { name: "Starters" })).getByRole("button", { name: "Upload a video to simulate" }));
    expect(p.onUpload).toHaveBeenCalledTimes(1);
    expect(p.onFill).not.toHaveBeenCalled();
  });

  it("Remix: a link to proven videos in Discover", () => {
    renderHome({ activeSkill: "remix" });
    const link = within(screen.getByRole("list", { name: "Starters" })).getByRole("link", { name: "Browse proven videos in Discover" });
    expect(link).toHaveAttribute("href", "/feed");
  });

  it("Edit: one starter that opens the picker again (its row opens it in the tap)", () => {
    const p = renderHome({ activeSkill: "edit", editOpen: true });
    fireEvent.click(within(screen.getByRole("list", { name: "Starters" })).getByRole("button", { name: "Choose a raw take to edit" }));
    expect(p.onUpload).toHaveBeenCalledTimes(1);
  });

  it("Explore: its niches; a tap fills", () => {
    const p = renderHome({ activeSkill: "explore" });
    const rows = within(screen.getByRole("list", { name: "Starters" })).getAllByRole("button");
    expect(rows.map((b) => b.textContent)).toEqual(SKILL_STARTERS.explore!.map((s) => s.label));
    fireEvent.click(rows[0]!);
    expect(p.onFill).toHaveBeenCalledWith("Budget cooking");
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
      summary: { tile: { lead: "hooks", frame: null, still: null }, line: "3 hooks · tested 2h ago", gauge: null },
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
        line: "3 hooks · tested 2h ago",
        gauge: { number: 66, describes: "66% would stop to watch", href: "/simulation/hook/t1/k1" },
      },
    },
    {
      id: "t2",
      title: "Fake a $10M camera move",
      when: null,
      summary: {
        tile: { lead: "video", frame: "/frames/0.jpg", still: null },
        line: "Video · tested 5h ago",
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
    expect(row).toHaveAccessibleDescription("3 hooks · tested 2h ago");
    expect(row).toHaveTextContent("3 hooks · tested 2h ago");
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
    const link = screen.getByRole("link", { name: "66% would stop to watch: open the result for Meal prep for busy students" });
    expect(link).toHaveAttribute("href", "/simulation/hook/t1/k1");
    expect(link).toHaveAccessibleDescription("");
    expect(link).toHaveTextContent("66");
    expect(link).toHaveStyle({ width: "40px", height: "40px" });
    expect(rowOf("Meal prep for busy students").contains(link)).toBe(false);
    expect(itemOf("Meal prep for busy students").contains(link)).toBe(true);
    fireEvent.click(link);
    expect(p.onOpenThread).not.toHaveBeenCalled();

    expect(screen.getByRole("link", { name: "38% watch to the end: open the result for Fake a $10M camera move" })).toHaveAccessibleDescription("");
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

describe("HomeScreen — the picture beside the greeting (owner 2026-12-09)", () => {
  const opener = () => screen.getByRole("button", { name: "Open menu" });
  const openerSlot = () => opener().closest<HTMLElement>('[data-part="opener"]')!;

  it("the opener is first in the greeting's row: Open menu, not a link to You", () => {
    renderHome();
    expect(opener()).toHaveTextContent("NL");
    expect(openerSlot()).toHaveClass("flex", "shrink-0", "md:hidden");
    // In the greeting's row, before it; no row of its own above the greeting any more.
    const row = openerSlot().parentElement!;
    expect(row).toHaveAttribute("data-part", "head");
    expect(row.firstElementChild).toBe(openerSlot());
    expect(row).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(document.querySelector(".h-\\[var\\(--mobile-nav-band\\)\\]")).toBeNull();
    // Profile ("You" until 2026-12-05) is a row in the drawer now: no link to it on Home, by either name.
    expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
    expect(screen.queryByRole("link", { name: "You" })).toBeNull();
    expect(document.querySelector('a[href="/profile"], a[href="/you"]')).toBeNull();
  });

  it("the row holds the picture and the greeting alone: no balance tag (usage meter, no number in the chrome)", () => {
    const { container } = render(<HomeScreen {...props()} />);
    expect(container.querySelector('[data-part="credits"]')).toBeNull();
    expect(openerSlot().parentElement!.children).toHaveLength(2);
    expect(screen.queryByText(/credits?$|% used/)).not.toBeInTheDocument();
  });

  it("the line under the greeting starts under the greeting's text on a phone, not under the picture", () => {
    renderHome({ face: { picture: null, initials: "NL", platform: "tiktok", handle: "nia" } });
    // px-1 + 36 + 12 (the picture and the row's gap) = the identity line's px-1 + 48.
    expect(document.querySelector('[data-part="identity"]')).toHaveClass("max-md:ml-12");
  });

  it("without an opener the greeting keeps the whole width and the line is not indented", () => {
    renderHome({ opener: undefined, face: { picture: null, initials: "NL", platform: "tiktok", handle: "nia" } });
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("(100vw-40px)");
    expect(document.querySelector('[data-part="identity"]')).not.toHaveClass("max-md:ml-12");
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
    // Right after the greeting's row (the picture and the greeting, owner 2026-12-09).
    expect(screen.getByRole("heading", { level: 1 }).closest('[data-part="head"]')!.nextElementSibling).toBe(line);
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
  it("reads top row, greeting, money, the skills card, carousel, Recent, then the dock: the field", () => {
    renderHome({ money: { state: "shown", amount: "$0", goal: "$65k" }, remixes: <div data-testid="carousel" /> });
    const order = [
      screen.getByRole("button", { name: "Open menu" }),
      screen.getByRole("heading", { level: 1 }),
      screen.getByRole("link", { name: "Money made: $0 of $65k" }),
      screen.getByRole("region", { name: "Skills" }),
      screen.getByTestId("carousel"),
      screen.getByRole("heading", { name: "Recent" }),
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
    expect(dock).toHaveClass("sticky", "bottom-0", "px-2", "pb-[8px]", "md:px-4", "md:pb-[24px]");
    // No ground, as everywhere since 2026-12-09; taps beside the field reach the page.
    expect(dock.className).not.toMatch(/\bbg-|before:/);
    expect(dock).toHaveClass("pointer-events-none");
    expect(screen.getByTestId("slot").parentElement).toHaveClass("pointer-events-auto");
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
