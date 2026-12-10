/** @vitest-environment happy-dom */

/**
 * ThreadField with its toolbar (`bar`), as Home, New chat and a thread draw it (one field on every
 * screen since 2026-12-04, when Home's two-line variant went): no pills and no More (the chips above
 * the field are the skills), a bottom row of "+", the audience and send, and a picked skill as a tag
 * in Skills' place. Rendered for real.
 *
 * Stand-ins are browser APIs only, as in `thread-field.test.tsx`: the OS file picker (the hidden
 * input's `click`), object URLs and the video element. The callbacks are the component's props:
 * they are what the composer passes, so they are spies here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { BILLABLE_BY_TOOL, type ToolId } from "@/components/app/home/composer-controls";
import { creditCost } from "@/lib/pricing";
import { fieldSkillLabel, HOME_PLACEHOLDER_BY_TOOL } from "../field-copy";
import { ThreadField, type FieldBar, type ThreadFieldProps } from "../thread-field";

const priceOf = (tool: ToolId): number | null => {
  const action = BILLABLE_BY_TOOL[tool];
  return action ? creditCost(action) : null;
};

function home(over: Partial<FieldBar> = {}): FieldBar {
  return {
    audience: { label: "@nia.tests", open: false, onOpen: vi.fn() },
    picked: null,
    onClearPicked: vi.fn(),
    ...over,
  };
}

function props(over: Partial<ThreadFieldProps> = {}): ThreadFieldProps {
  return {
    value: "",
    onChange: vi.fn(),
    onKeyDown: vi.fn(),
    onSubmit: vi.fn((e: React.FormEvent<HTMLFormElement>) => e.preventDefault()),
    tool: "chat",
    onSelectTool: vi.fn(),
    priceOf,
    canSend: false,
    busy: false,
    online: true,
    streaming: false,
    onStop: vi.fn(),
    video: null,
    onVideoChange: vi.fn(),
    evidence: null,
    onRemoveEvidence: vi.fn(),
    onDropFile: vi.fn(),
    errors: [],
    placeholder: "Ask anything, or pick a skill",
    ariaLabel: "Ask anything about your content",
    sendLabel: "Send message",
    onOpenMore: vi.fn(),
    moreOpen: false,
    bar: home(),
    ...over,
  };
}

function renderField(over: Partial<ThreadFieldProps> = {}) {
  const p = props(over);
  return { p, ...render(<ThreadField {...p} />) };
}

const clip = (name = "take.mp4", type = "video/mp4") => new File(["x"], name, { type });
const text = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const picked = () => document.querySelector('[data-part="picked-skill"]');
/** The picked tag's label: the skill's name (no price since 2026-12-09). */
const pickedLabel = () => (picked() ? within(picked() as HTMLElement).getAllByRole("button")[0]! : null);

beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:test/1");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ThreadField on Home: no skill pills, here or in a thread (2026-11-26)", () => {
  const PILLS = ["Simulate", "Hooks", "Script", "Remix", "More"];

  it("with a bar, no pills and no More: Skills opens the menu", () => {
    const { p } = renderField();
    for (const name of PILLS) expect(screen.queryByRole("button", { name })).toBeNull();
    fireEvent.click(button("Skills"));
    expect(p.onOpenMore).toHaveBeenCalledTimes(1);
  });

  it("without a bar, the same: no pills, Skills instead", () => {
    renderField({ bar: null });
    for (const name of PILLS) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(button("Skills")).toBeInTheDocument();
  });
});

describe("ThreadField on Home: the audience", () => {
  it("is a button named for the audience that opens a dialog, and says whether it is open", () => {
    const onOpen = vi.fn();
    const p = props({ bar: home({ audience: { label: "@nia.tests", open: false, onOpen } }) });
    const { rerender } = render(<ThreadField {...p} />);
    const audience = button("Audience: @nia.tests");
    expect(audience).toHaveAttribute("aria-haspopup", "dialog");
    expect(audience).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(audience);
    expect(onOpen).toHaveBeenCalledTimes(1);
    rerender(<ThreadField {...p} bar={home({ audience: { label: "@nia.tests", open: true, onOpen } })} />);
    expect(button("Audience: @nia.tests")).toHaveAttribute("aria-expanded", "true");
  });
});

describe("ThreadField on Home: the picked skill", () => {
  it("shows on the toolbar, under the text, in Skills' place: the skill's name alone, no price (owner 2026-12-09)", () => {
    const { p, rerender } = renderField({ tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 } }) });
    expect(text().compareDocumentPosition(picked()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Skills" })).toBeNull();
    expect(pickedLabel()).toHaveTextContent(/^Hooks$/);
    expect(pickedLabel()).not.toHaveAccessibleDescription();
    rerender(<ThreadField {...p} tool="test" bar={home({ picked: { label: "Simulate", price: 10 } })} />);
    expect(pickedLabel()).toHaveTextContent(/^Simulate$/);
    expect(pickedLabel()).not.toHaveAccessibleDescription();
    rerender(<ThreadField {...p} tool="chat" bar={home({ picked: { label: "Chat", price: null } })} />);
    expect(pickedLabel()).toHaveTextContent(/^Chat$/);
  });

  it("is not there when nothing is picked", () => {
    renderField();
    expect(picked()).toBeNull();
  });

  it("its cross is named for the skill, clears it and puts focus in the text", () => {
    const onClearPicked = vi.fn();
    renderField({ tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 }, onClearPicked }) });
    const cross = button("Remove Hooks");
    expect(picked()).toContainElement(cross);
    fireEvent.click(cross);
    expect(onClearPicked).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(text());
  });

  it("Backspace in an empty text clears the picked skill and is not passed on", () => {
    const onClearPicked = vi.fn();
    const { p } = renderField({ tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 }, onClearPicked }) });
    const notCancelled = fireEvent.keyDown(text(), { key: "Backspace" });
    expect(onClearPicked).toHaveBeenCalledTimes(1);
    expect(p.onKeyDown).not.toHaveBeenCalled();
    expect(notCancelled).toBe(false);
  });

  it("Backspace with text typed is a normal key: passed on, the skill stays", () => {
    const onClearPicked = vi.fn();
    const { p } = renderField({ value: "a", tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 }, onClearPicked }) });
    fireEvent.keyDown(text(), { key: "Backspace" });
    expect(p.onKeyDown).toHaveBeenCalledTimes(1);
    expect(onClearPicked).not.toHaveBeenCalled();
  });

  it("a held Backspace that ran out of text does not take the picked skill with it", () => {
    const onClearPicked = vi.fn();
    const { p } = renderField({ tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 }, onClearPicked }) });
    fireEvent.keyDown(text(), { key: "Backspace", repeat: true });
    expect(onClearPicked).not.toHaveBeenCalled();
    expect(p.onKeyDown).toHaveBeenCalledTimes(1);
  });

  it("Backspace with no skill picked is passed on", () => {
    const { p } = renderField();
    fireEvent.keyDown(text(), { key: "Backspace" });
    expect(p.onKeyDown).toHaveBeenCalledTimes(1);
    expect(p.bar!.onClearPicked).not.toHaveBeenCalled();
  });

  it("other keys in an empty text with a skill picked are passed on", () => {
    const onClearPicked = vi.fn();
    const { p } = renderField({ tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 }, onClearPicked }) });
    fireEvent.keyDown(text(), { key: "Enter" });
    expect(p.onKeyDown).toHaveBeenCalledTimes(1);
    expect(onClearPicked).not.toHaveBeenCalled();
  });
});

describe("ThreadField on Home: picking a skill moves focus to the next step", () => {
  it("a skill that takes words: the text", () => {
    const { p, rerender } = renderField();
    expect(document.activeElement).not.toBe(text());
    rerender(<ThreadField {...p} tool="hooks" bar={home({ picked: { label: "Hooks", price: 1 } })} />);
    expect(document.activeElement).toBe(text());
  });

  it("Simulate with no video: + (the text would open the phone's keyboard)", () => {
    const { p, rerender } = renderField();
    rerender(<ThreadField {...p} tool="test" bar={home({ picked: { label: "Simulate", price: 10 } })} />);
    expect(document.activeElement).toBe(button("Add a video"));
  });

  it("Simulate with a video already staged: the text", () => {
    const { p, rerender } = renderField({ video: clip() });
    rerender(<ThreadField {...p} tool="test" bar={home({ picked: { label: "Simulate", price: 10 } })} />);
    expect(document.activeElement).toBe(text());
  });

  it("a rerender that keeps the same skill does not take focus back", () => {
    const { p, rerender } = renderField({ tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 } }) });
    button("Audience: @nia.tests").focus();
    rerender(<ThreadField {...p} value="m" tool="hooks" bar={home({ picked: { label: "Hooks", price: 1 } })} />);
    expect(document.activeElement).toBe(button("Audience: @nia.tests"));
  });
});

describe("ThreadField on Home: the card", () => {
  it("the text is one line at rest, with or without a bar (Home's two-line text went 2026-12-04)", () => {
    const { unmount } = renderField();
    expect(text()).toHaveAttribute("rows", "1");
    unmount();
    renderField({ bar: null });
    expect(text()).toHaveAttribute("rows", "1");
  });

  it("from md up a solid card; on a phone the Claude app's glass card (owner 2026-12-09)", () => {
    for (const bar of [undefined, null]) {
      const { unmount } = renderField(bar === null ? { bar: null } : {});
      const card = screen.getByTestId("thread-field");
      // Desktop: solid, claude.ai's ring and fall.
      expect(card).toHaveClass("bg-float", "rounded-3xl", "shadow-[var(--shadow-field)]");
      // Phone: glass (the token's fill, the inline blur), radius 26, the floating fall.
      expect(card).toHaveClass("max-md:bg-glass-field", "max-md:rounded-[var(--radius-composer)]!", "max-md:shadow-[var(--shadow-field-float)]!");
      // A light blur, as the Claude app's (owner 2026-12-10, calibrated in iOS Safari against its
      // screenshots): the words under the field stay readable as shapes; no saturation.
      expect(card.style.backdropFilter).toBe("blur(5px)");
      unmount();
    }
  });

  it("on a phone the toolbar is the app's: a round +, pills for words, a round send", () => {
    renderField();
    expect(screen.getByRole("button", { name: "Add a video" }).className).toMatch(/max-md:rounded-full.*max-md:w-9|max-md:w-9.*max-md:rounded-full/);
    expect(screen.getByRole("button", { name: "Skills" })).toHaveClass("max-md:h-9", "max-md:rounded-full", "max-md:px-3.5");
    // The app's controls are #404040 on its #303030 card (owner 2026-12-10, measured): the hover tint.
    expect(screen.getByRole("button", { name: "Skills" })).toHaveClass("max-md:bg-hover");
    expect(screen.getByRole("button", { name: "Add a video" })).toHaveClass("max-md:bg-hover");
    // Its placeholder, #96958d on the card: the text at 55% on a phone.
    expect(text()).toHaveClass("max-md:placeholder:text-foreground/55");
    expect(screen.getByRole("textbox").className).toContain("max-md:text-lead");
  });
});

describe("ThreadField on Home: what it shares with the thread's field", () => {
  it("+ opens the video picker", () => {
    renderField();
    const input = screen.getByLabelText("Choose a video file") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {}); // the OS picker
    fireEvent.click(button("Add a video"));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("send is a submit named by sendLabel, and submits when it can", () => {
    const { p } = renderField({ canSend: true, value: "meal prep", sendLabel: "Generate hooks" });
    const send = button("Generate hooks");
    expect(send).toHaveAttribute("type", "submit");
    fireEvent.click(send);
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
  });

  it("a staged video shows its tile", () => {
    renderField({ tool: "test", video: clip() });
    expect(screen.getByTestId("field-video")).toBeInTheDocument();
    expect(button("Remove video")).toBeInTheDocument();
  });

  it("errors show under the field as alerts", () => {
    renderField({ errors: [null, "Upload failed. Try again."] });
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Upload failed. Try again."]);
  });

  it("the hook brief, dismissed with no video, hands focus to + (there is no Simulate pill here)", () => {
    const onDismissBrief = vi.fn();
    renderField({ tool: "test", brief: { hookLine: "This is $5 of food." }, onDismissBrief });
    fireEvent.click(button("Dismiss hook brief"));
    expect(onDismissBrief).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Add a video"));
  });
});

describe("ThreadField on Home: names", () => {
  it("every control has a name, with a skill picked and a video staged", () => {
    renderField({ tool: "test", video: clip(), bar: home({ picked: { label: "Simulate", price: 10 } }) });
    for (const b of screen.getAllByRole("button")) {
      expect((b.getAttribute("aria-label") ?? b.textContent ?? "").trim()).not.toBe("");
    }
  });
});

// ── Final fix round (brief 2026-11-23) ───────────────────────────────────────
const simulatePicked = () => home({ picked: { label: "Simulate", price: 10 } });
const audiencePrefix = () => {
  const span = Array.from(button("Audience: @nia.tests").querySelectorAll("span")).find((s) => s.textContent === "Audience: ");
  if (!span) throw new Error("no prefix span");
  return span;
};

describe("ThreadField on Home: Simulate with no video says what to do (A2)", () => {
  it("+ is an ink pill reading Add video, same name, same picker, and focus lands on it after the pick", () => {
    const { p, rerender } = renderField();
    rerender(<ThreadField {...p} tool="test" bar={simulatePicked()} />);
    const add = button("Add a video");
    expect(add).toHaveTextContent(/^Add video$/);
    expect(add).toHaveClass("bg-action", "text-action-foreground", "rounded-md", "h-8", "tap-44");
    expect(document.activeElement).toBe(add);
    const input = screen.getByLabelText("Choose a video file") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(add);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("a staged video brings the round + back", () => {
    renderField({ tool: "test", video: clip(), bar: simulatePicked() });
    expect(button("Add a video")).not.toHaveTextContent("Add video");
    expect(screen.queryByText("Add video")).toBeNull();
  });

  it("the pill turning back into the circle keeps a keyboard user's focus on it", () => {
    const { p, rerender } = renderField({ tool: "test", bar: simulatePicked() });
    button("Add a video").focus();
    rerender(<ThreadField {...p} tool="test" video={clip()} bar={simulatePicked()} />);
    expect(screen.queryByText("Add video")).toBeNull();
    expect(document.activeElement).toBe(button("Add a video"));
  });

  it.each([
    ["chat", null],
    ["hooks", { label: "Hooks", price: 1 }],
  ] as const)("another skill (%s) keeps the round +", (tool, pick) => {
    renderField({ tool, bar: home({ picked: pick }) });
    expect(screen.queryByText("Add video")).toBeNull();
    expect(button("Add a video")).not.toHaveClass("bg-action");
  });

  it("the thread's field says the same: Simulate with no video makes + read Add video there too", () => {
    renderField({ tool: "test", bar: null });
    expect(button("Add a video")).toHaveTextContent(/^Add video$/);
  });
});

describe("ThreadField on Home: the audience control keeps the handle whole (A3)", () => {
  it("the prefix is its own span, shown from 768 up only (the toolbar shares a phone's row); the name is unchanged", () => {
    renderField();
    expect(audiencePrefix()).toHaveClass("max-md:hidden");
    expect(button("Audience: @nia.tests")).toHaveAccessibleName("Audience: @nia.tests");
  });

  it("the handle truncates rather than wrapping when the row is crowded (Add video and a picked skill)", () => {
    renderField({ tool: "test", bar: simulatePicked() });
    expect(audiencePrefix().parentElement).toHaveClass("min-w-0", "truncate");
    expect(button("Audience: @nia.tests")).toHaveClass("min-w-0");
    expect(button("Audience: @nia.tests")).toHaveAccessibleName("Audience: @nia.tests");
  });
});

describe("ThreadField on Home: the picked pill's cross answers the pointer (A10)", () => {
  it("has a hover tint and darkens its ink on the soft tag", () => {
    renderField({ tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 } }) });
    expect(button("Remove Hooks")).toHaveClass("hover:bg-active", "hover:text-foreground");
  });
});

describe("ThreadField on Home: the messages line up with the text (A5)", () => {
  const messages = () => screen.getByRole("alert").parentElement;
  it("the block takes the text's left padding (px-1.5) in both layouts", () => {
    const { unmount } = renderField({ errors: ["That upload didn't go through."] });
    expect(messages()).toHaveClass("px-1.5");
    expect(text()).toHaveClass("px-1.5");
    unmount();
    renderField({ bar: null, errors: ["That upload didn't go through."] });
    expect(messages()).toHaveClass("px-1.5");
    expect(text()).toHaveClass("px-1.5");
  });
});

describe("ThreadField on Home: a tap on the audience while its popover is open only closes it (B6)", () => {
  it("pointerdown then click with the popover open does not reopen it; a keyboard click does", () => {
    const onOpen = vi.fn();
    renderField({ bar: home({ audience: { label: "@nia.tests", open: true, onOpen } }) });
    fireEvent.pointerDown(button("Audience: @nia.tests"));
    fireEvent.click(button("Audience: @nia.tests"), { detail: 1 }); // a pointer click
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(button("Audience: @nia.tests"), { detail: 0 }); // the keyboard
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("with the popover closed a pointer tap opens it", () => {
    const onOpen = vi.fn();
    renderField({ bar: home({ audience: { label: "@nia.tests", open: false, onOpen } }) });
    fireEvent.pointerDown(button("Audience: @nia.tests"));
    fireEvent.click(button("Audience: @nia.tests"), { detail: 1 });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("ThreadField on Home: send says which skill it runs (B6; no credits since 2026-12-09)", () => {
  it("while a skill is picked, send is described by the tag's text", () => {
    renderField({ tool: "hooks", canSend: true, value: "meal prep", sendLabel: "Generate hooks", bar: home({ picked: { label: "Hooks", price: 1 } }) });
    expect(button("Generate hooks")).toHaveAccessibleDescription("Hooks");
  });

  it("with nothing picked send has no description", () => {
    renderField({ canSend: true, value: "hello" });
    expect(button("Send message")).not.toHaveAttribute("aria-describedby");
  });
});

describe("field copy for Home", () => {
  it("the placeholders, verbatim", () => {
    expect(HOME_PLACEHOLDER_BY_TOOL.chat).toBe("Ask anything, or pick a skill");
    expect(HOME_PLACEHOLDER_BY_TOOL.hooks).toBe("What's the video about?");
    expect(HOME_PLACEHOLDER_BY_TOOL.script).toBe("What's the video about?");
  });

  it("Ideas asks a question too (final fix A8)", () => {
    expect(HOME_PLACEHOLDER_BY_TOOL.idea).toBe("What do you want ideas about?");
  });

  it.each([
    ["test", "Simulate"],
    ["hooks", "Hooks"],
    ["script", "Script"],
    ["remix", "Remix"],
    ["account", "Account"],
    ["idea", "Ideas"],
    ["explore", "Explore"],
  ] as const)("a skill's name in the field: %s is %s", (tool, label) => {
    expect(fieldSkillLabel(tool)).toBe(label);
  });
});

describe("ThreadField — closed, as the Claude app's field with nothing in it (owner 2026-12-10)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const card = () => screen.getByTestId("thread-field");

  it("at rest and empty it is closed: one row on a phone, + · the text · send, the pills only while open", () => {
    renderField();
    expect(card()).toHaveAttribute("data-collapsed");
    // The closed look is the phone's only (every class `max-md:`): a row, a full pill 16 from the sides.
    expect(card()).toHaveClass(
      "max-md:data-[collapsed]:flex",
      "max-md:data-[collapsed]:mx-2",
      "max-md:data-[collapsed]:p-2",
      "max-md:data-[collapsed]:rounded-full!",
      "max-md:data-[collapsed]:[&_[data-open-only]]:hidden",
    );
    // Skills and the audience sit inside the parts a closed card hides; + and send do not.
    expect(screen.getByRole("button", { name: "Skills" }).closest("[data-open-only]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Audience: @nia.tests" }).closest("[data-open-only]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Add a video" }).closest("[data-open-only]")).toBeNull();
    expect(card().querySelector('[data-part="field-send"]')!.closest("[data-open-only]")).toBeNull();
  });

  it("opens while anything in it has the focus, and closes a moment after the focus leaves", () => {
    vi.useFakeTimers();
    renderField();
    act(() => text().focus());
    expect(card()).not.toHaveAttribute("data-collapsed");
    act(() => text().blur());
    // Not at once: a tap on Skills takes the focus from the text first, and on a phone the field is still
    // riding the keyboard down (200 ms): it closes once it has landed.
    expect(card()).not.toHaveAttribute("data-collapsed");
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(card()).not.toHaveAttribute("data-collapsed");
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(card()).toHaveAttribute("data-collapsed");
  });

  it("a focus that comes back within the moment keeps it open", () => {
    vi.useFakeTimers();
    renderField();
    act(() => text().focus());
    act(() => text().blur());
    act(() => screen.getByRole("button", { name: "Skills" }).focus());
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(card()).not.toHaveAttribute("data-collapsed");
  });

  it.each<[string, Partial<ThreadFieldProps>]>([
    ["text in it", { value: "meal prep" }],
    ["a picked skill", { tool: "hooks", bar: home({ picked: { label: "Hooks", price: 1 } }) }],
    ["the skill menu open", { moreOpen: true }],
    ["the audience sheet open", { bar: home({ audience: { label: "@nia.tests", open: true, onOpen: () => {} } }) }],
    ["an error under it", { errors: ["Could not send"] }],
  ])("stays open with %s", (_name, over) => {
    renderField(over);
    expect(card()).not.toHaveAttribute("data-collapsed");
  });
});
