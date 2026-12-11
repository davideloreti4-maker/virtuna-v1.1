/** @vitest-environment happy-dom */

/**
 * RowMenu from 768: Claude desktop's menu (spec 2026-12-11-popup-polish-part2, `shell/desktop-menu.ts`), rendered
 * for real with Radix underneath; `matchMedia` is the one stand-in (the phone's sheet or the desk's menu), and the
 * page's clock (`performance.now`) is moved by hand for the confirming Delete. The phone's behaviour is
 * `row-menu.test.tsx`'s; here only that the phone's classes are the ones it had and that it does not wait.
 */

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { CONFIRM_WAIT_MS } from "@/components/posted-next/after-posting-card";
import { MD_DESKTOP_MENU_ITEM } from "@/components/shell/desktop-menu";

import { RowMenu, type RowMenuProps } from "../row-menu";
import { MENU_CANCEL, MENU_ITEM } from "../row-menu-layer";

function widthIs(view: "phone" | "desk") {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: view === "desk" && /min-width:\s*768px/.test(query),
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

/** The page's clock the confirming Delete reads, moved by hand. */
function clock() {
  vi.useFakeTimers({ toFake: ["performance"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}
const later = (ms: number) => vi.advanceTimersByTime(ms);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const TITLE = "Gym hooks, the 5am test";

function renderMenu(over: Partial<RowMenuProps> = {}) {
  const p: RowMenuProps = {
    title: TITLE,
    renameFrom: TITLE,
    pinned: false,
    onRename: vi.fn(),
    onTogglePin: vi.fn(),
    onDelete: vi.fn(),
    ...over,
  };
  render(<RowMenu {...p} />);
  return { p };
}

const more = () => screen.getByRole("button", { name: `More: ${TITLE}` });
const dialog = () => screen.getByRole("dialog");
const item = (name: string) => within(dialog()).getByRole("button", { name });
const classes = (el: Element) => el.className.split(/\s+/);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
const open = () => {
  more().focus();
  fireEvent.click(more());
};

// The desk's look is added in `md:` classes only: every class the phone reads is the one it read before.
describe("The shared rows: the phone's classes as they were", () => {
  const phone = (list: string) => list.split(" ").filter((c) => !c.startsWith("md:"));

  it("MENU_ITEM: its desk part is MD_DESKTOP_MENU_ITEM (the regular weight kept in dark); its phone part unchanged", () => {
    expect(MENU_ITEM.split(" ")).toEqual(expect.arrayContaining([...MD_DESKTOP_MENU_ITEM.split(" "), "md:font-normal!"]));
    expect(phone(MENU_ITEM)).toEqual([
      "flex", "min-h-[52px]", "w-full", "items-center", "gap-3", "rounded-xl", "px-2", "text-left", "text-ui", "font-[560]",
      "text-foreground", "transition-colors", "duration-150", "hover:bg-hover",
      "max-md:gap-[11px]", "max-md:rounded-none", "max-md:px-5", "max-md:text-lead", "max-md:font-normal!", "max-md:leading-[22px]",
      "max-md:focus-visible:-outline-offset-2!", "max-md:active:bg-hover",
      "max-md:[&>svg]:ml-0.5", "max-md:[&>svg]:size-5", "max-md:[&>svg]:text-foreground/80",
    ]);
    expect(phone(MENU_CANCEL)).toEqual([...phone(MENU_ITEM).filter((c) => c !== "text-foreground"), "justify-center", "text-foreground-secondary"]);
  });
});

describe("RowMenu on a desk: Claude desktop's menu", () => {
  beforeEach(() => widthIs("desk"));

  it("its surface, 240 wide; a 28 header, the name in 13 grey; rows of 28 (`MENU_ITEM`), Delete in the red", () => {
    renderMenu({ inside: "5 hooks" });
    open();
    expect(classes(dialog())).toEqual(expect.arrayContaining(["bg-float", "rounded-2xl", "border-0", "px-1.5", "py-1", "w-[240px]"]));
    expect(within(dialog()).getByRole("heading").parentElement).toHaveClass("h-7");
    expect(within(dialog()).getByRole("heading")).toHaveClass("text-meta", "text-foreground-secondary");
    // A plain label, no cross (Claude desktop's menus close on Escape or a press outside), in every step.
    expect(within(dialog()).queryByRole("button", { name: "Close" })).toBeNull();
    for (const row of dialog().querySelectorAll('[data-part="menu-row"]')) expect(row).toHaveClass("min-h-[52px]", "md:min-h-7");
    for (const name of ["Rename", "Pin"]) expect(item(name).className).toBe(MENU_ITEM);
    expect(classes(item("Delete"))).toEqual(
      expect.arrayContaining(["md:h-7", "md:text-sm", "md:font-normal!", "md:text-error", "md:[&>svg]:text-error"]),
    );
    expect(classes(item("Rename"))).not.toContain("md:text-error");
  });

  // Replaces the old desk geometry (a 44 header shortened to 36 over a 52 question row): rows and headers are 28
  // in every step, and a double click is kept off the confirming Delete by time (below), not by position.
  it("the question keeps the same 28 header; the question 14 over its whole line in 13; Delete a 28 pill in the red, Cancel the menu's", () => {
    renderMenu({ inside: "5 hooks" });
    open();
    fireEvent.click(item("Delete"));
    expect(within(dialog()).getByRole("heading").parentElement).toHaveClass("h-7");
    expect(within(dialog()).getByRole("heading").parentElement).not.toHaveClass("md:h-9");
    expect(within(dialog()).queryByRole("button", { name: "Close" })).toBeNull();
    expect(within(dialog()).getByText("Delete this chat?")).toHaveClass("text-ui", "md:text-sm");
    expect(within(dialog()).getByText("Delete this chat?").parentElement).not.toHaveClass("md:h-[52px]");
    const line = within(dialog()).getByText("This also deletes what's in it (5 hooks). It can't be undone.");
    expect(line).toHaveClass("line-clamp-2", "text-label", "md:line-clamp-none", "md:text-meta");
    expect(classes(item("Delete"))).toEqual(expect.arrayContaining(["h-11", "text-ui", "md:h-7", "md:rounded-lg", "md:text-sm", "text-error"]));
    expect(item("Cancel").className).toBe(MENU_CANCEL);
  });

  // The first row (on opening) and Cancel (at a question) take the focus: a tint there, not the app's white ring.
  it("the rows and Cancel show their focus as a tint, not the app's ring", () => {
    for (const shared of [MENU_ITEM, MENU_CANCEL]) {
      expect(shared.split(" ")).toEqual(expect.arrayContaining(["md:focus-visible:outline-none!", "md:focus-visible:bg-hover"]));
    }
    renderMenu();
    open();
    expect(item("Rename")).toHaveFocus();
    expect(classes(item("Rename"))).toContain("md:focus-visible:outline-none!");
  });

  it("Escape closes it; the focus is back on More", async () => {
    renderMenu();
    open();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(more()).toHaveFocus();
  });

  it("the rename field and Save are 28 in 14; the phone's 44 and 16 stay", () => {
    renderMenu();
    open();
    fireEvent.click(item("Rename"));
    const field = within(dialog()).getByRole("textbox", { name: `Rename ${TITLE}` });
    expect(classes(field)).toEqual(expect.arrayContaining(["h-11", "text-title", "md:h-7", "md:text-sm"]));
    expect(classes(item("Save"))).toEqual(expect.arrayContaining(["h-11", "md:h-7", "md:text-sm"]));
  });

  // The sidebar's chat row draws Claude desktop's small "…" (`renderTrigger`, passed on to `RowMenuLayer`).
  it("a caller's own trigger opens the same menu, in place of the three dots", async () => {
    renderMenu({
      renderTrigger: (ref) => (
        <button ref={ref} type="button" aria-label={`More: ${TITLE} (own)`}>
          …
        </button>
      ),
    });
    expect(screen.queryByRole("button", { name: `More: ${TITLE}` })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: `More: ${TITLE} (own)` }));
    expect(await screen.findByRole("button", { name: /Rename/ })).toBeInTheDocument();
  });
});

// The phone's rows keep their places (Cancel where Delete was); the desk's do not (rows of 28, the question and its
// line over two or three), so there the second press of a double click is kept off by time, as You's Disconnect.
describe("RowMenu — the confirming Delete and the clock", () => {
  beforeEach(() => clock());

  it("on a desk: Delete, then Delete within the wait does nothing; after the wait it deletes once, the focus on More", async () => {
    widthIs("desk");
    let focused: Element | null = null;
    const onDelete = vi.fn(() => (focused = document.activeElement));
    renderMenu({ onDelete });
    open();
    fireEvent.click(item("Delete"));
    later(100);
    fireEvent.click(item("Delete"));
    expect(onDelete).not.toHaveBeenCalled();
    expect(within(dialog()).getByText("Delete this chat?")).toBeInTheDocument();
    later(CONFIRM_WAIT_MS - 101);
    fireEvent.click(item("Delete"));
    expect(onDelete).not.toHaveBeenCalled();
    later(1);
    fireEvent.click(item("Delete"));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(focused).toBe(more());
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("on the phone it does not wait: Delete, then Delete at once deletes (its place is never Delete's)", () => {
    widthIs("phone");
    const { p } = renderMenu();
    open();
    fireEvent.click(item("Delete"));
    fireEvent.click(item("Delete"));
    expect(p.onDelete).toHaveBeenCalledTimes(1);
  });
});
