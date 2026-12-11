/** @vitest-environment happy-dom */

/**
 * HomeScreen — Home as drawn (spec 2026-11-23 §3, refined 2026-12-04: the field docked, the skill
 * chips above it; no line under the greeting since 2026-12-10), rendered for real. Every value comes in
 * as a prop, so nothing is stubbed; the field is a plain slot.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { useState } from "react";

import { MenuButton } from "@/components/shell/menu-button";

import { HomeScreen, type HomeRecentRow, type HomeScreenProps, type HomeSkillId } from "../home-screen";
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
    // The drawer's opener as a container passes it: the top bar's menu button (owner 2026-12-10).
    opener: <MenuButton variant="lines" />,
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
    // No band behind it (owner 2026-12-09): the dock has no ground of its own, and a tap beside the field
    // reaches the page; the field itself takes taps.
    expect(dock.className).not.toMatch(/\bbg-|before:/);
    expect(dock).toHaveClass("pointer-events-none");
    // As the Claude app's (owner 2026-12-10, measured): on a phone the page goes a little dim and soft from
    // 20 above the field and fades out under it to the dock's foot, the dock's width (`ScrollEdge`). The
    // edge lies inside the dock's box (Safari blurs a backdrop only there): the dock reaches 20 above the
    // field on a phone, its layout as before (`-mt-5 pt-5`). A tap on the field focuses it without Safari
    // panning the page (`data-keyboard-dock`).
    const edge = dock.querySelector<HTMLElement>('[data-part="edge-bottom"]');
    expect(edge).not.toBeNull();
    expect(edge).toHaveClass("absolute", "-inset-x-2", "-top-5", "-bottom-2", "-z-10", "md:hidden", "pointer-events-none");
    expect(edge!.parentElement).toContainElement(screen.getByTestId("slot"));
    expect(edge!.parentElement).toHaveClass("relative");
    expect(dock).toHaveClass("-mt-5", "pt-5", "md:mt-0", "md:pt-0");
    expect(dock).toHaveAttribute("data-keyboard-dock");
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

describe("HomeScreen — the phone's top bar and the picture beside the greeting (owner 2026-12-10)", () => {
  const FACE = { picture: null, initials: "NL", platform: "tiktok" as const, handle: "nia" };
  const opener = () => screen.getByRole("button", { name: "Open menu" });
  const bar = () => opener().closest<HTMLElement>("[data-place-bar]")!;

  it("the menu is the top bar's first part, New chat its last, no title: not in the greeting's row, no link to You", () => {
    renderHome({ trailing: <button type="button">New chat</button> });
    expect(bar()).toHaveClass("fixed", "md:hidden");
    const buttons = bar().querySelectorAll("button");
    expect(buttons[0]).toBe(opener());
    expect(buttons[buttons.length - 1]).toHaveAccessibleName("New chat");
    // No title: the bar's only words are its buttons'.
    expect(bar().querySelector("h1, div[aria-hidden='true']")).toBeNull();
    expect(bar().textContent).toBe("New chat");
    expect(document.querySelector('[data-part="head"]')!.contains(opener())).toBe(false);
    // Profile ("You" until 2026-12-05) is a row in the drawer: no link to it on Home, by either name.
    expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
    expect(screen.queryByRole("link", { name: "You" })).toBeNull();
    expect(document.querySelector('a[href="/profile"], a[href="/you"]')).toBeNull();
  });

  it("the greeting's row holds the greeting alone: no picture beside it (owner 2026-12-11: with the top bar's round buttons it read as a second top bar), no balance tag", () => {
    const { container } = render(<HomeScreen {...props({ face: FACE })} />);
    const head = container.querySelector<HTMLElement>('[data-part="head"]')!;
    expect(container.querySelector('[data-part="credits"]')).toBeNull();
    expect(container.querySelector('[data-part="face-phone"]')).toBeNull();
    expect(head.children).toHaveLength(1);
    expect(head.firstElementChild?.tagName).toBe("H1");
    // The heading takes the size a greeting without a picture beside it gets, centred at every width.
    expect(head.firstElementChild?.className).toContain("calc((100vw-40px)*0.08)");
    expect(head.firstElementChild).toHaveClass("text-center");
    expect(screen.queryByText(/credits?$|% used/)).not.toBeInTheDocument();
  });

  it("on a phone 16 under the top bar (the picture's 16 when there is one); the page is not pulled up under it any more", () => {
    renderHome({ face: FACE });
    expect(document.querySelector('[data-part="face"]')).toHaveClass("max-md:mt-4");
    expect(document.querySelector('[data-part="head"]')).not.toHaveClass("mt-4");
    cleanup();
    renderHome({ face: null });
    const head = document.querySelector<HTMLElement>('[data-part="head"]')!;
    expect(head).toHaveClass("mt-4", "px-1", "md:mt-0");
    expect(screen.getByTestId("home-next")).not.toHaveClass("max-md:-mt-[var(--mobile-nav-band)]");
  });

  it("without a picture the greeting keeps the whole width", () => {
    renderHome({ face: null });
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("(100vw-40px)");
  });
});

describe("HomeScreen — one screen on a phone (owner 2026-12-10: \"users shouldn't be able to scroll\")", () => {
  it("the page clips what does not fit, keeps the room of the field at rest, and has no room for the keyboard", () => {
    const { container } = render(<HomeScreen {...props({ remixes: <div data-testid="carousel" /> })} />);
    const page = container.querySelector<HTMLElement>('[data-part="page"]')!;
    expect(page).toHaveClass("max-md:min-h-0", "max-md:[overflow-y:clip]", "max-md:pb-[72px]");
    expect(container.querySelector('[data-part="keyboard-room"]')).toBeNull();
  });

  it("the field floats over the page's foot (out of its flow), so opening it squeezes nothing", () => {
    const { container } = render(<HomeScreen {...props()} />);
    expect(container.querySelector('[data-part="dock"]')).toHaveClass("max-md:absolute", "max-md:inset-x-0", "max-md:bottom-0");
  });

  it("the carousel takes the room left, up to what its widest cards need; the page centres the rest", () => {
    const { container } = render(<HomeScreen {...props({ remixes: <div data-testid="carousel" /> })} />);
    const tight = screen.getByTestId("carousel").parentElement!;
    // Never hidden for height (owner 2026-12-11: "carousel ad back on mobile and desktop always"): the page keeps the
    // room an 88 card needs by its compact form (home-stats.test.tsx); the cards only shrink.
    expect(tight.className).not.toMatch(/max-height:[0-9.]+px\)\]:hidden/);
    const room = tight.parentElement!;
    expect(room).toHaveClass("mt-5", "md:mt-8");
    // 320: the room a 152 card needs (152 × 3 / 2 + 92 around it). A tall phone's slack is shared above and below.
    expect(room).toHaveClass("max-md:flex-1", "max-md:max-h-[320px]", "max-md:min-h-0", "max-md:[container-type:size]");
    expect(container.querySelector('[data-part="page"]')).toHaveClass("max-md:justify-center");
    expect(room.className).toContain("[--remix-card-w:clamp(120px,");
    expect(room).toHaveClass("max-md:[container-name:home-room]");
  });

  it("with less room than a 120 card and its Remix need (Safari's page on most iPhones), smaller cards and no Remix under them", () => {
    render(<HomeScreen {...props({ remixes: <div data-testid="carousel" /> })} />);
    const tight = screen.getByTestId("carousel").parentElement!;
    // 50 = the section's head and its row's padding; the card's preview still has Remix.
    expect(tight).toHaveClass(
      "[@container_home-room_(max-height:271.98px)]:[--remix-card-w:clamp(88px,calc((100cqh_-_50px)*2/3),120px)]",
      "[@container_home-room_(max-height:271.98px)]:[&_[data-part=remix-go]]:hidden",
    );
  });

  it("no Recent on a phone (the menu lists the chats)", () => {
    renderHome({ recentOnDesktop: true });
    expect(screen.getByRole("heading", { name: "Recent" }).closest("section")).toHaveClass("max-md:hidden");
  });
});

describe("HomeScreen — Recent is not stretched across a wide page (A9)", () => {
  it("from md up it is capped at the field's width and centred", () => {
    renderHome({ recentOnDesktop: true });
    expect(recentSection()).toHaveClass("md:mx-auto", "md:w-full", "md:max-w-[720px]");
  });
});

describe("HomeScreen — no line under the greeting (owner 2026-12-10: \"remove the earned line\")", () => {
  it("shows neither the handle nor what was earned under the greeting, and no link to Earn", () => {
    const { container } = render(<HomeScreen {...props({ face: { picture: null, initials: "NL", platform: "tiktok", handle: "nia.cooks" } })} />);
    expect(container.querySelector('[data-part="identity"], [data-part="handle"], [data-part="money"]')).toBeNull();
    expect(screen.queryByText(/earned/)).toBeNull();
    expect(screen.queryByText("@nia.cooks")).toBeNull();
    expect(container.querySelector('a[href="/earn"]')).toBeNull();
    // The greeting's row is followed by the skills card.
    const head = container.querySelector<HTMLElement>('[data-part="head"]')!;
    expect(head.nextElementSibling).toContainElement(screen.getByRole("region", { name: "Skills" }));
  });
});

describe("HomeScreen — order", () => {
  it("reads top row, greeting, the skills card, carousel, Recent, then the dock: the field", () => {
    renderHome({ remixes: <div data-testid="carousel" /> });
    const order = [
      screen.getByRole("button", { name: "Open menu" }),
      screen.getByRole("heading", { level: 1 }),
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

describe("HomeScreen — from md, Claude desktop's new chat (item 10)", () => {
  const FACE = { picture: null, initials: "NL", platform: "tiktok" as const, handle: "nia" };
  const column = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-part="page"]')!.parentElement!;

  it("one flex column holds the page's parts and the field: the greeting, then the field, then the card (by order; the DOM keeps the phone's)", () => {
    const { container } = render(<HomeScreen {...props({ face: FACE, remixes: <div data-testid="carousel" />, recentOnDesktop: true })} />);
    const page = container.querySelector<HTMLElement>('[data-part="page"]')!;
    const dock = dockOf(container);
    // The page draws no box from md: its parts and the dock are items of one column.
    expect(page).toHaveClass("md:contents");
    expect(page.parentElement).toBe(dock.parentElement);
    expect(column(container)).toHaveClass("flex", "flex-col");
    // Before the field the face and the greeting; the field next; the card, the carousel and Recent after it.
    expect(container.querySelector('[data-part="face"]')).toHaveClass("md:-order-2");
    expect(container.querySelector('[data-part="head"]')).toHaveClass("md:-order-2");
    expect(dock).toHaveClass("md:-order-1");
    for (const el of [guideOf(), screen.getByTestId("carousel").parentElement!.parentElement!, recentSection()!]) {
      expect(el.className).not.toMatch(/\bmd:-?order-/);
    }
  });

  it("the field is in the page's flow from md (docked only on a phone), 24 under the greeting's line and 28 over the card", () => {
    const { container } = render(<HomeScreen {...props()} />);
    const dock = dockOf(container);
    expect(dock).toHaveClass("sticky", "md:static", "md:pb-[24px]");
    expect(container.querySelector('[data-part="head"]')).toHaveClass("md:mb-4");
    expect(screen.getByTestId("slot").parentElement).toHaveClass("mt-2");
    expect(guideOf()).toHaveClass("md:mt-1");
    expect(guideOf()).not.toHaveClass("md:mt-8");
  });

  it("the greeting from md: regular, -0.02em over the inline -0.035em; still 36", () => {
    renderHome();
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("md:text-4xl", "md:font-normal", "md:tracking-[-0.02em]!");
  });

  it("the page's top from md: the greeting about 312 down an 860 window, with the face above it or without", () => {
    const bare = render(<HomeScreen {...props({ face: null })} />);
    expect(column(bare.container)).toHaveClass("md:pt-[clamp(40px,calc(50vh-120px),306px)]");
    cleanup();
    const withFace = render(<HomeScreen {...props({ face: FACE })} />);
    expect(column(withFace.container)).toHaveClass("md:pt-[clamp(40px,calc(50vh-192px),234px)]");
    expect(withFace.container.querySelector('[data-part="page"]')).not.toHaveClass("md:pt-[clamp(40px,12vh,140px)]");
  });

  const STATS = {
    accountId: "acct-1",
    platform: "tiktok" as const,
    handle: "nia",
    followers: 12_400,
    avgViews: 38_000,
    engagement: 0.061,
    countedOn: "2026-12-11",
    stale: false,
  };

  it("with the account's figures the profile block is the item before the field: the figures go with the greeting, under it", () => {
    const { container } = render(<HomeScreen {...props({ face: FACE, stats: STATS, remixes: <div data-testid="carousel" />, recentOnDesktop: true })} />);
    const profile = container.querySelector<HTMLElement>('[data-part="profile"]')!;
    const dock = dockOf(container);
    // The block, not its parts, takes the order (its parts would otherwise leave the figures after the greeting's
    // place), and its 16 is under its last line, the figures: the field's box 24 under them.
    expect(profile).toHaveClass("md:-order-2", "md:mb-4");
    expect(profile.parentElement).toHaveAttribute("data-part", "page");
    expect(dock).toHaveClass("md:-order-1");
    const [face, head, stats] = [...profile.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(stats).toHaveAttribute("data-part", "stats");
    // (Their phone orders, `max-md:order-1` / `-2`, stay.)
    for (const el of [face, head, stats]) expect(el.className).not.toMatch(/(^|\s)md:-?order-/);
    // The figures stay 8 under the greeting (main's), not 24.
    expect(head).not.toHaveClass("md:mb-4");
    expect(stats).toHaveClass("mt-2");
    // The greeting keeps its desk weight and tracking inside the block.
    expect(within(head).getByRole("heading", { level: 1 })).toHaveClass("md:font-normal", "md:tracking-[-0.02em]!");
    for (const el of [guideOf(), screen.getByTestId("carousel").parentElement!.parentElement!, recentSection()!]) {
      expect(el.className).not.toMatch(/\bmd:-?order-/);
    }
  });

  it("the page's top from md gives the figures' room back (their 39 and the 8 above them), drawn or held while on their way", () => {
    // Face and figures: the face's 72 and the figures' 47 off the bare top.
    const both = render(<HomeScreen {...props({ face: FACE, stats: STATS })} />);
    expect(column(both.container)).toHaveClass("md:pt-[clamp(40px,calc(50vh-239px),187px)]");
    cleanup();
    // The figures alone, held unseen while on their way: the same room.
    const held = render(<HomeScreen {...props({ face: null, stats: null, statsPending: true })} />);
    expect(held.container.querySelector('[data-part="stats"]')).toHaveAttribute("data-pending");
    expect(column(held.container)).toHaveClass("md:pt-[clamp(40px,calc(50vh-167px),259px)]");
    cleanup();
    // No figures and none on their way: the top as before (the picture's only).
    const none = render(<HomeScreen {...props({ face: FACE, stats: null, statsPending: false })} />);
    expect(none.container.querySelector('[data-part="profile"]')).toBeNull();
    expect(column(none.container)).toHaveClass("md:pt-[clamp(40px,calc(50vh-192px),234px)]");
  });

  it("New chat (the empty chat) keeps its docked field: not part of this change", () => {
    const { container } = render(<HomeScreen {...props({ mode: "chat" })} />);
    expect(dockOf(container)).not.toHaveClass("md:static");
    expect(dockOf(container)).not.toHaveClass("md:-order-1");
  });
});

describe("HomeScreen — the creator's face (owner 2026-11-26)", () => {
  it("draws the picture above the greeting with the platform's mark (the handle no longer under it, owner 2026-12-10)", () => {
    const { container } = render(
      <HomeScreen {...props({ face: { picture: "https://example.test/nia.jpg", initials: "NL", platform: "tiktok", handle: "nia.cooks" } })} />,
    );
    expect(container.querySelector('[data-part="face"] [data-platform-badge="tiktok"]')).not.toBeNull();
    expect(container.querySelector('[data-part="handle"]')).toBeNull();
  });

  it("on a phone too: the picture centred above the greeting, 16 under the top bar and 16 over the greeting (owner 2026-12-11)", () => {
    const { container } = render(<HomeScreen {...props({ face: { picture: null, initials: "NL", platform: "tiktok", handle: "nia" } })} />);
    const face = container.querySelector<HTMLElement>('[data-part="face"]')!;
    const head = container.querySelector<HTMLElement>('[data-part="head"]')!;
    // Shown at every width (no `hidden`), centred, before the greeting's row.
    expect(face).not.toHaveClass("hidden");
    expect(face).toHaveClass("flex", "justify-center", "mb-4", "max-md:mt-4");
    expect(face.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The 16 under the top bar is the picture's now: the greeting's row adds none on top of the picture's 16.
    expect(head).not.toHaveClass("mt-4");
    expect(face.querySelector("img, [data-slot='avatar']") ?? face.firstElementChild).not.toBeNull();
  });

  it("New chat too: the picture centred above \"What are we making?\" (owner 2026-12-11: \"home and new chat\")", () => {
    const { container } = render(
      <HomeScreen {...props({ mode: "chat", face: { picture: null, initials: "NL", platform: "tiktok", handle: "nia" } })} />,
    );
    const face = container.querySelector<HTMLElement>('[data-part="face"]')!;
    expect(face).not.toBeNull();
    expect(face).not.toHaveClass("hidden");
    const heading = screen.getByRole("heading", { level: 1, name: "What are we making?" });
    expect(face.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no face: nothing of it", () => {
    const { container } = render(<HomeScreen {...props()} />);
    expect(container.querySelector('[data-part="face"]')).toBeNull();
    expect(container.querySelector('[data-part="handle"]')).toBeNull();
  });
});

describe("HomeScreen — New chat (owner 2026-11-26: an empty chat, not Home; refined 2026-12-04)", () => {
  it("draws a heading, every skill by stage and the field; no greeting, money, carousel or Recent", () => {
    const { container } = render(
      <HomeScreen {...props({ mode: "chat", remixes: <div data-testid="carousel" />, recentOnDesktop: true })} />,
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
