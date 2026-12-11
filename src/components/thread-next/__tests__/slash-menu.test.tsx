/** @vitest-environment happy-dom */

/**
 * SlashMenu — what "/" in the field offers under the new look, rendered for real (Radix
 * underneath), next to a real textarea that holds the focus, as the composer mounts it. No
 * stand-ins. No price on any row (owner 2026-12-09: "remove credits everywhere").
 */

import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import type { ToolId } from "@/components/app/home/composer-controls";
import { MD_DESKTOP_MENU, MD_DESKTOP_MENU_ITEM_TWO } from "@/components/shell/desktop-menu";
import { MORE_SKILLS, SKILL_MENU } from "../more-sheet";
import { SLASH_SKILLS, SlashMenu, slashMatches, type SlashMenuProps } from "../slash-menu";

const ids = (query: string) => slashMatches(query).map((skill) => skill.id);

describe("slashMatches", () => {
  it('"" matches every skill, the four of Home\'s cards first, then More\'s three', () => {
    expect(ids("")).toEqual(["test", "hooks", "script", "remix", "idea", "explore", "account"]);
  });

  it("matches the start of a word, trimmed and case-blind", () => {
    expect(ids("ho")).toEqual(["hooks"]);
    expect(ids("HO ")).toEqual(["hooks"]);
  });

  it("the old commands still land", () => {
    expect(ids("test")).toEqual(["test"]);
    expect(ids("simulate")).toEqual(["test"]);
    expect(ids("ideas")).toEqual(["idea"]);
    expect(ids("idea")).toEqual(["idea"]);
    expect(ids("account")).toEqual(["account"]);
  });

  it("a name that starts with what was typed comes before one that only contains it", () => {
    // One letter: "i" is in Simulate, Script and Remix too, but it starts Ideas.
    expect(slashMatches("i")[0]!.id).toBe("idea");
    expect(slashMatches("a")[0]!.id).toBe("account");
    expect(slashMatches("e")[0]!.id).toBe("explore");
    expect(slashMatches("s").map((skill) => skill.id).slice(0, 2)).toEqual(["test", "script"]);
    // "re" starts Remix and Read my account (in the menu's order) and is only inside Explore.
    expect(slashMatches("re").map((skill) => skill.id)).toEqual(["remix", "account", "explore"]);
  });

  it("matches nothing for a name no skill has", () => {
    expect(ids("zz")).toEqual([]);
  });

  it("its copy is the skill menu's rows', word for word", () => {
    // Edit is in no "/" list: the list is open to everyone and the editor is not; it is reached by its chip and the field's pill.
    for (const menu of SKILL_MENU.filter((skill) => skill.id !== "edit")) {
      const skill = SLASH_SKILLS.find((s) => s.id === menu.id);
      expect(skill?.label).toBe(menu.label);
      expect(skill?.line).toBe(menu.line);
    }
    for (const more of MORE_SKILLS) {
      const skill = SLASH_SKILLS.find((s) => s.id === more.id);
      expect(skill?.label).toBe(more.label);
      expect(skill?.line).toBe(more.line);
    }
  });
});

/** The prices the menu showed until 2026-12-09: a caller that still hands them in must see none. */
const OLD_PRICES: Partial<Record<ToolId, number>> = { test: 10, hooks: 1, script: 2, remix: 10, idea: 1, explore: 3, account: 5 };
/** No credit word, no number (a price), no " · " (the dot a price stood behind). */
const NO_PRICE = /credit|\d|·/i;

/** The field as the composer draws it: an outer element (the anchor) holding the text, and the
 *  menu inside it while the text starts with "/". */
function Field({ open = true, ...over }: Partial<SlashMenuProps> & { open?: boolean }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={anchorRef}>
      <textarea aria-label="Message" />
      {open && <SlashMenu query="" onSelect={() => {}} anchorRef={anchorRef} side="top" {...over} />}
    </div>
  );
}

/** Opens the menu the way typing "/" does: the text has the focus, then the menu mounts. */
function renderOpen(over: Partial<SlashMenuProps> = {}) {
  const result = render(<Field open={false} {...over} />);
  const textarea = screen.getByRole("textbox", { name: "Message" });
  textarea.focus();
  result.rerender(<Field {...over} />);
  return { ...result, textarea };
}

const SEVEN = ["Simulate", "Hooks", "Script", "Remix", "Ideas", "Explore", "Read my account"];
const layer = () => screen.getByRole("dialog", { name: "Skills" });
const rows = () => within(layer()).queryAllByRole("button");
const row = (name: string) => within(layer()).getByRole("button", { name });
/** Radix runs its focus work in effects and on a timer. */
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SlashMenu", () => {
  it("lists the seven skills in order, each described by its line alone: no price", () => {
    renderOpen();
    expect(rows()).toHaveLength(SEVEN.length);
    SEVEN.forEach((name, i) => expect(rows()[i]).toHaveAccessibleName(name));
    expect(row("Simulate")).toHaveAccessibleDescription("See how your audience reacts");
    expect(row("Hooks")).toHaveAccessibleDescription("Write scroll-stopping openings");
    expect(row("Script")).toHaveAccessibleDescription("Write a full script, timed");
    expect(row("Remix")).toHaveAccessibleDescription("Rebuild a proven video");
    expect(row("Ideas")).toHaveAccessibleDescription("Get ideas for your audience");
    expect(row("Explore")).toHaveAccessibleDescription("Find outliers in your niche");
    expect(row("Read my account")).toHaveAccessibleDescription("See what works on your account");
    expect(layer().textContent).not.toMatch(NO_PRICE);
  });

  it("shows no credits even for a caller that still hands it a price (owner 2026-12-09)", () => {
    renderOpen({ priceOf: (id) => OLD_PRICES[id] ?? null });
    expect(layer().textContent).not.toMatch(NO_PRICE);
    for (const button of rows()) expect(button.getAttribute("aria-describedby") ?? "").not.toMatch(/price/);
  });

  it("carries none of the old menu's words: no group labels, no MAX, no command hints", () => {
    renderOpen();
    const words = layer().textContent ?? "";
    for (const legacy of ["MAKE", "TEST", "MAX", "A real video"]) expect(words).not.toContain(legacy);
    expect(words).not.toMatch(/\/[a-z]/);
  });

  it("filters by the typed query; a query that matches nothing says so", () => {
    const { rerender } = renderOpen({ query: "ho" });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveAccessibleName("Hooks");

    rerender(<Field query="zz" />);
    expect(rows()).toHaveLength(0);
    expect(within(layer()).getByText("No skill by that name")).toBeInTheDocument();
  });

  it("a click on a row picks that skill; its press leaves the focus in the text", () => {
    const onSelect = vi.fn();
    const { textarea } = renderOpen({ onSelect });
    // A press whose default is cancelled does not move the focus (fireEvent answers false).
    expect(fireEvent.mouseDown(row("Explore"))).toBe(false);
    expect(document.activeElement).toBe(textarea);
    fireEvent.click(row("Explore"));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("explore");
  });

  it("a row reached with Tab and picked from the keyboard hands the focus back to the text", () => {
    const onSelect = vi.fn();
    const { textarea } = renderOpen({ onSelect });
    row("Script").focus();
    expect(document.activeElement).toBe(row("Script"));
    fireEvent.click(row("Script"));
    expect(onSelect).toHaveBeenCalledWith("script");
    expect(document.activeElement).toBe(textarea);
  });

  it("marks the first listed row as the one Enter takes, and only that one", () => {
    const { rerender } = renderOpen();
    const [first, ...others] = rows();
    expect(first).toHaveAttribute("data-enter", "true");
    expect(first).toHaveAccessibleName("Simulate");
    for (const row of others) expect(row.getAttribute("data-enter")).not.toBe("true");

    rerender(<Field query="re" />);
    const marked = rows().filter((row) => row.getAttribute("data-enter") === "true");
    expect(marked).toHaveLength(1);
    expect(marked[0]).toBe(rows()[0]);
    expect(marked[0]).toHaveAccessibleName("Remix");
  });

  it("opening it leaves the focus in the field's text", async () => {
    const { textarea } = renderOpen();
    await settle();
    expect(layer()).toBeInTheDocument();
    expect(document.activeElement).toBe(textarea);
  });

  // Popup polish part 2 (2a): the phone and the desktop draw the same markup, so the desktop menu
  // (`shell/desktop-menu.ts`) comes only through `md:` classes and the phone's classes are as they were.
  it("from 768 up it is the desktop menu, through md: classes only; the phone's classes are unchanged", () => {
    renderOpen();
    const [first, second] = rows();
    expect(layer()).toHaveClass(MD_DESKTOP_MENU);
    expect(first).toHaveClass(MD_DESKTOP_MENU_ITEM_TWO);
    expect(second).toHaveClass(MD_DESKTOP_MENU_ITEM_TWO);
    expect(first).toHaveClass("md:bg-hover");
    expect(second).not.toHaveClass("md:bg-hover");

    const phone = (el: Element) => [...el.classList].filter((c) => !c.startsWith("md:")).sort();
    const was = (classes: string) => classes.split(" ").sort();
    expect(phone(first!)).toEqual(was("group/row flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors duration-150 bg-surface-sunken"));
    expect(phone(second!)).toEqual(was("group/row flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors duration-150 hover:bg-surface-sunken"));
    expect(phone(first!.querySelector("span")!)).toEqual(was("flex size-9 shrink-0 items-center justify-center rounded-full text-foreground transition-colors duration-150 bg-float"));
    expect(phone(first!.querySelector('[id$="-name"]')!)).toEqual(was("block text-ui font-[560] text-foreground"));
    expect(phone(layer()).filter((c) => /^(?:w|p|px|py|rounded|bg|shadow|border)-/.test(c)).sort()).toEqual(
      was("w-[360px] rounded-4xl border-0 bg-float p-2 shadow-[var(--shadow-float)]! shadow-md"),
    );
  });

  it("is a layer named Skills, standing on the side it is asked for", async () => {
    const { rerender } = renderOpen({ side: "top" });
    expect(layer()).toHaveAttribute("data-side", "top");
    rerender(<Field side="bottom" />);
    await settle();
    expect(layer()).toHaveAttribute("data-side", "bottom");
  });
});
