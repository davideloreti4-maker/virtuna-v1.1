/** @vitest-environment happy-dom */

/**
 * FilterPanel on its own: the body and its count are worked out only while the panel is open (the
 * count runs a search over the whole library, and the hub renders on every key), and a choice that
 * matches nothing cannot be applied. The real panel, on a phone (the sheet); `countOf` and `onApply`
 * are the hub's callbacks, recorded.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { FilterPanel, type FilterChoice } from "../filter-panel";

const NICHES = [
  { key: "food", label: "Food", count: 2 },
  { key: "tech", label: "Tech", count: 1 },
];
const APPLIED: FilterChoice = { niche: null, platform: null, order: "views" };

function renderPanel(open: boolean, countOf: (choice: FilterChoice) => number, onApply = vi.fn()) {
  const props = {
    onOpenChange: vi.fn(),
    anchor: <button type="button">Filter</button>,
    niches: NICHES,
    applied: APPLIED,
    countOf,
    onApply,
    returnFocus: () => null,
  };
  const view = render(<FilterPanel open={open} {...props} />);
  return { ...view, props, reopen: (next: boolean) => view.rerender(<FilterPanel open={next} {...props} />) };
}

beforeEach(() => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("FilterPanel — the count only while open", () => {
  it("closed: nothing is counted; open: the choice is counted; closed again: nothing more", async () => {
    const countOf = vi.fn(() => 3);
    const { reopen } = renderPanel(false, countOf);
    expect(countOf).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();

    reopen(true);
    const sheet = await screen.findByRole("dialog", { name: "Filter" });
    expect(within(sheet).getByRole("button", { name: "Show 3 videos" })).toBeInTheDocument();
    expect(countOf).toHaveBeenCalledWith(APPLIED);

    reopen(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    countOf.mockClear();
    reopen(false);
    expect(countOf).not.toHaveBeenCalled();
  });
});

describe("FilterPanel — a choice that matches nothing", () => {
  it("Show 0 videos waits (aria-disabled), and a press applies nothing and keeps the panel open", async () => {
    const onApply = vi.fn();
    const countOf = (choice: FilterChoice) => (choice.niche === "tech" ? 0 : 3);
    const { props } = renderPanel(true, countOf, onApply);
    const sheet = await screen.findByRole("dialog", { name: "Filter" });
    expect(within(sheet).getByRole("button", { name: "Show 3 videos" })).not.toHaveAttribute("aria-disabled");

    fireEvent.click(within(within(sheet).getByRole("group", { name: "Niche" })).getByRole("button", { name: "Tech" }));
    const show = within(sheet).getByRole("button", { name: "Show 0 videos" });
    expect(show).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(show);
    expect(onApply).not.toHaveBeenCalled();
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Filter" })).toBeInTheDocument();

    // Back to a choice with videos: it applies.
    fireEvent.click(within(within(sheet).getByRole("group", { name: "Niche" })).getByRole("button", { name: "Food" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Show 3 videos" }));
    expect(onApply).toHaveBeenCalledWith({ niche: "food", platform: null, order: "views" });
  });
});

describe("FilterPanel — the order lives in one place", () => {
  /** From 768: the menu on the Filter button, with the order's own menu beside it. */
  const onADesk = () =>
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(min-width: 768px)",
          media: query,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );

  it("on a phone the sheet holds the Order row (the page has no other order control there)", async () => {
    renderPanel(true, () => 3);
    const sheet = await screen.findByRole("dialog", { name: "Filter" });
    expect(within(sheet).getByRole("group", { name: "Order" })).toBeInTheDocument();
  });

  it("on a desk the menu has no Order row (the order menu stands beside Filter, seen twice 2026-12-04); the order applied stays", async () => {
    onADesk();
    const onApply = vi.fn();
    renderPanel(true, () => 3, onApply);
    const menu = await screen.findByRole("dialog", { name: "Filter" });
    expect(within(menu).queryByRole("group", { name: "Order" })).toBeNull();
    fireEvent.click(within(menu).getByRole("button", { name: "Food" }));
    fireEvent.click(within(menu).getByRole("button", { name: "Show 3 videos" }));
    expect(onApply).toHaveBeenCalledWith({ niche: "food", platform: null, order: "views" });
  });

  // Claude desktop's menu surface (`shell/desktop-menu.ts`), with the room its chips need; the title 14.
  it("on a desk the menu is the desktop menu's surface, padded 16 for its chips, its title 14", async () => {
    onADesk();
    renderPanel(true, () => 3);
    const menu = await screen.findByRole("dialog", { name: "Filter" });
    const classes = menu.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["bg-float", "rounded-2xl", "border-0", "p-4", "w-[380px]"]));
    expect(classes).not.toContain("px-1.5");
    expect(within(menu).getByRole("heading", { name: "Filter" })).toHaveClass("text-sm", "font-[560]");
  });

  // The first chip takes the focus as the menu opens: on a desk a tint shows it, not the app's white ring.
  it("on a desk a chip's focus is a tint, not the app's ring; the first chip has the focus", async () => {
    onADesk();
    renderPanel(true, () => 3);
    const menu = await screen.findByRole("dialog", { name: "Filter" });
    const niche = within(menu).getByRole("group", { name: "Niche" });
    const all = within(niche).getByRole("button", { name: "All" });
    await waitFor(() => expect(all).toHaveFocus());
    expect(all).toHaveClass("md:focus-visible:outline-none!", "md:focus-visible:bg-action/85");
    expect(within(niche).getByRole("button", { name: "Food" })).toHaveClass("md:focus-visible:outline-none!", "md:focus-visible:bg-active");
  });
});
