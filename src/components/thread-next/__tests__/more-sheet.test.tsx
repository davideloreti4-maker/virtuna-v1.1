/** @vitest-environment happy-dom */

/**
 * MoreSheet — the field's skill menu ("Skills" since 2026-11-26): every skill and the profile read,
 * rendered for real (Radix underneath). The audience and the lens live in the audience sheet now. The one stand-in is `matchMedia`, which decides phone sheet or desktop popover.
 * The last block wires the sheet to the real ThreadField the way the composer does: no price anywhere
 * (owner 2026-12-09: "remove credits everywhere"), so no credit and no " · 1" after a picked skill.
 */

import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import type { ToolId } from "@/components/app/home/composer-controls";
import { DESKTOP_MENU, DESKTOP_MENU_ITEM_TWO } from "@/components/shell/desktop-menu";
import { MORE_SKILLS, MoreSheet, SKILL_MENU, type MoreSheetProps } from "../more-sheet";
import { ThreadField } from "../thread-field";

/** The viewport, as `matchMedia` reports it: desktop is 768 and wider. */
function viewport(wide: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: wide && /min-width:\s*768px/.test(query),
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

const SKILLS: MoreSheetProps["skills"] = [
  { id: "idea", label: "Ideas", line: "A few video ideas for your audience" },
  { id: "explore", label: "Explore", line: "Videos doing well in your niche" },
  { id: "account", label: "Read my account", line: "What works on your account" },
];

function props(over: Partial<MoreSheetProps> = {}): MoreSheetProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    skills: SKILLS,
    onSelectSkill: vi.fn(),
    onReadFile: vi.fn(),
    ...over,
  };
}

/** No credit word, no number (a price), no " · " (the dot a price stood behind). */
const NO_PRICE = /credit|\d|·/i;

const dialog = () => screen.getByRole("dialog", { name: "Skills" });
const row = (name: RegExp) => within(dialog()).getByRole("button", { name });

beforeEach(() => viewport(false));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MoreSheet on the phone", () => {
  it("is a bottom sheet named Skills, each row its name and its line, and no price", () => {
    render(<MoreSheet {...props()} />);
    expect(dialog()).toBeInTheDocument();
    expect(document.querySelector('[data-slot="sheet-handle"]')).not.toBeNull();
    expect(row(/^Ideas/)).toHaveTextContent(/^IdeasA few video ideas for your audience$/);
    expect(row(/^Explore/)).toHaveTextContent(/^ExploreVideos doing well in your niche$/);
    expect(row(/^Read my account/)).toHaveTextContent(/^Read my accountWhat works on your account$/);
    expect(row(/^Read a file/)).toHaveTextContent(/^Read a fileReads a person from a screenshot$/);
    expect(dialog().textContent).not.toMatch(NO_PRICE);
  });

  it("shows no credits even for a caller that still hands it prices (owner 2026-12-09)", () => {
    const priced = SKILLS.map((skill) => ({ ...skill, price: 5 }));
    render(<MoreSheet {...props({ skills: priced, readFilePrice: 2 })} />);
    expect(dialog().textContent).not.toMatch(NO_PRICE);
    for (const button of within(dialog()).getAllByRole("button")) {
      expect(button.getAttribute("aria-describedby") ?? "").not.toMatch(/price/);
    }
  });

  it("is not there while closed", () => {
    render(<MoreSheet {...props({ open: false })} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    [/^Ideas/, "idea"],
    [/^Explore/, "explore"],
    [/^Read my account/, "account"],
  ] as const)("the %s row selects its skill and closes the sheet", (name, id) => {
    const p = props();
    render(<MoreSheet {...p} />);
    fireEvent.click(row(name));
    expect(p.onSelectSkill).toHaveBeenCalledWith(id);
    expect(p.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Read a file asks for the file inside the tap, before the sheet closes", () => {
    const calls: string[] = [];
    const p = props({
      onReadFile: vi.fn(() => calls.push("read")),
      onOpenChange: vi.fn((open: boolean) => calls.push(`open:${open}`)),
    });
    render(<MoreSheet {...p} />);
    fireEvent.click(row(/^Read a file/));
    expect(calls).toEqual(["read", "open:false"]);
    expect(p.onSelectSkill).not.toHaveBeenCalled();
  });

  // Final review (6): the names a screen reader reads.
  it("its title is Skills; it holds no audience row and no platform lens (the field's audience control has them)", () => {
    render(<MoreSheet {...props()} />);
    expect(within(dialog()).getByRole("heading", { level: 2, name: "Skills" })).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: /^Audience/ })).toBeNull();
    expect(within(dialog()).queryByRole("group", { name: "Platform" })).toBeNull();
  });

  it("marks the skill the next send uses, and no other", () => {
    render(<MoreSheet {...props({ selected: "explore" })} />);
    expect(row(/^Explore/)).toHaveAttribute("aria-current", "true");
    expect(row(/^Ideas/)).not.toHaveAttribute("aria-current");
  });

  it.each([
    ["Ideas", "A few video ideas for your audience"],
    ["Explore", "Videos doing well in your niche"],
    ["Read my account", "What works on your account"],
    ["Read a file", "Reads a person from a screenshot"],
  ])("the %s row is named for the skill; its line alone is its description", (name, description) => {
    render(<MoreSheet {...props()} />);
    const button = within(dialog()).getByRole("button", { name });
    expect(button).toHaveAccessibleName(name);
    expect(button).toHaveAccessibleDescription(description);
  });

  it("Escape closes it", () => {
    const p = props();
    render(<MoreSheet {...p} />);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(p.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Close closes it", () => {
    const p = props();
    render(<MoreSheet {...p} />);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    expect(p.onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("MoreSheet on desktop", () => {
  function WithField(over: Partial<MoreSheetProps>) {
    const anchorRef = useRef<HTMLDivElement>(null);
    return (
      <>
        <div ref={anchorRef} data-testid="field-anchor" />
        <MoreSheet {...props(over)} anchorRef={anchorRef} />
      </>
    );
  }

  beforeEach(() => viewport(true));

  it("is a popover over the field, not a bottom sheet: no handle, no scrim", () => {
    render(<WithField />);
    expect(dialog()).toBeInTheDocument();
    expect(document.querySelector('[data-slot="sheet-handle"]')).toBeNull();
    expect(document.querySelector('[data-slot="sheet-overlay"]')).toBeNull();
    expect(dialog()).toHaveAttribute("data-side", "top");
    expect(row(/^Read my account/)).toHaveTextContent(/^Read my accountWhat works on your account$/);
    expect(dialog().textContent).not.toMatch(NO_PRICE);
  });

  it("Escape closes it", () => {
    const p = props();
    render(<WithField onOpenChange={p.onOpenChange} />);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(p.onOpenChange).toHaveBeenCalledWith(false);
  });

  // Popup polish part 2 (2a): Claude desktop's menu (`shell/desktop-menu.ts`): no title and no ✕, named for a
  // screen reader by its label; Escape (above) and a press outside close it.
  it("is drawn as the desktop menu: its surface, the two-line rows, a check on the skill in use; no title, no ✕", async () => {
    const p = props({ selected: "explore" });
    render(<WithField {...p} />);
    expect(dialog()).toHaveAttribute("aria-label", "Skills");
    expect(dialog()).toHaveClass(DESKTOP_MENU);
    for (const name of [/^Ideas/, /^Explore/, /^Read a file/]) expect(row(name)).toHaveClass(DESKTOP_MENU_ITEM_TWO);
    expect(row(/^Explore/)).toHaveAttribute("aria-current", "true");
    expect(row(/^Explore/).querySelectorAll("svg")).toHaveLength(2);
    expect(row(/^Ideas/).querySelectorAll("svg")).toHaveLength(1);
    expect(within(dialog()).queryByRole("heading")).toBeNull();
    expect(within(dialog()).queryByRole("button", { name: "Close" })).toBeNull();
    // Radix hands the focus to the first row.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(document.activeElement).toBe(row(/^Ideas/));
  });

  it("a press outside closes it", async () => {
    const p = props();
    render(<WithField onOpenChange={p.onOpenChange} />);
    // Radix listens for a press outside from the next tick on.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    fireEvent.pointerDown(screen.getByTestId("field-anchor"));
    expect(p.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("without a field to stand on it falls back to the bottom sheet", () => {
    render(<MoreSheet {...props()} />);
    expect(document.querySelector('[data-slot="sheet-handle"]')).not.toBeNull();
  });
});

describe("Skills with the field, wired as the composer wires it", () => {
  function Composer() {
    const anchorRef = useRef<HTMLDivElement>(null);
    const [tool, setTool] = useState<ToolId>("chat");
    const [open, setOpen] = useState(false);
    const picked = SKILLS.find((s) => s.id === tool);
    return (
      <>
        <ThreadField
          value=""
          onChange={() => {}}
          onKeyDown={() => {}}
          onSubmit={(e) => e.preventDefault()}
          tool={tool}
          onSelectTool={setTool}
          priceOf={() => null}
          canSend
          busy={false}
          online
          streaming={false}
          onStop={() => {}}
          video={null}
          onVideoChange={() => {}}
          evidence={null}
          onRemoveEvidence={() => {}}
          onDropFile={() => {}}
          errors={[]}
          placeholder="Message Attila"
          ariaLabel="Ask anything about your content"
          sendLabel="Send message"
          anchorRef={anchorRef}
          moreOpen={open}
          onOpenMore={() => setOpen(true)}
          bar={{
            audience: { label: "Your TikTok audience", open: false, onOpen: () => {} },
            picked: picked ? { label: picked.label, price: null } : null,
            onClearPicked: () => setTool("chat"),
          }}
        />
        <MoreSheet {...props({ open, onOpenChange: setOpen, onSelectSkill: setTool, readFilePrice: null })} anchorRef={anchorRef} />
      </>
    );
  }

  it.each([
    ["phone", false],
    ["desktop", true],
  ] as const)("on the %s: a pick shows as the toolbar's tag, with no price and no dot, and the text has focus again", async (_view, wide) => {
    viewport(wide);
    render(<Composer />);
    fireEvent.click(screen.getByRole("button", { name: "Skills" }));
    fireEvent.click(row(/^Explore/));
    // Radix hands focus back on a timer once the layer is gone.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    const tag = document.querySelector('[data-part="picked-skill"]') as HTMLElement;
    const armed = within(tag).getByRole("button", { name: "Explore" });
    expect(armed).toHaveTextContent(/^Explore$/);
    expect(armed).not.toHaveAttribute("aria-describedby");
    expect(tag.textContent).not.toMatch(NO_PRICE);
    expect(screen.queryByRole("button", { name: "Skills" })).toBeNull();
    expect(within(tag).getByRole("button", { name: "Remove Explore" })).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it.each([
    ["phone", false],
    ["desktop", true],
  ] as const)("on the %s: closed without a pick, focus goes back to Skills, not to the page", async (_view, wide) => {
    viewport(wide);
    render(<Composer />);
    const more = screen.getByRole("button", { name: "Skills" });
    more.focus();
    fireEvent.click(more);
    expect(dialog()).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Skills" }));
  });

  /** Radix listens for an outside pointerdown from the next tick after it opens. */
  const settle = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

  it("on the desktop: a second tap on Skills closes it, and Skills says so", async () => {
    viewport(true);
    render(<Composer />);
    const more = () => screen.getByRole("button", { name: "Skills" });
    fireEvent.pointerDown(more());
    fireEvent.click(more(), { detail: 1 }); // a pointer click
    expect(dialog()).toBeInTheDocument();
    expect(more()).toHaveAttribute("aria-expanded", "true");
    await settle();
    fireEvent.pointerDown(more());
    fireEvent.click(more(), { detail: 1 }); // a pointer click
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(more()).toHaveAttribute("aria-expanded", "false");
  });

  it("on the desktop: a tap outside closes it without pulling focus to Skills", async () => {
    viewport(true);
    render(<Composer />);
    const more = screen.getByRole("button", { name: "Skills" });
    more.focus();
    fireEvent.click(more);
    expect(dialog()).toBeInTheDocument();
    await settle();
    fireEvent.pointerDown(document.body);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Skills" }));
  });

  it("the tag's label reopens the menu, to change the skill", () => {
    viewport(false);
    render(<Composer />);
    fireEvent.click(screen.getByRole("button", { name: "Skills" }));
    fireEvent.click(row(/^Ideas/));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ideas" }));
    expect(dialog()).toBeInTheDocument();
  });
});

describe("SKILL_MENU", () => {
  it("lists every skill: the four Home leads with (and Edit), then the rest", () => {
    expect(SKILL_MENU.map((skill) => skill.id)).toEqual(["test", "edit", "hooks", "script", "remix", "idea", "explore", "account"]);
    expect(SKILL_MENU[0]?.label).toBe("Simulate");
  });
});

describe("MORE_SKILLS", () => {
  it("names the account read as an action, so it is not mistaken for the accounts on the You page", () => {
    expect(MORE_SKILLS.map((skill) => skill.label)).toEqual(["Ideas", "Explore", "Read my account"]);
  });
});
