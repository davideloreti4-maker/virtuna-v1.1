/** @vitest-environment happy-dom */

/**
 * PackAnswer — the hook and idea pack (spec 2026-12-07 §2.1), rendered for real from the drawing's
 * fixtures. The numbers come from the fixture seals through the real `stopNumberOf`, as the thread reads
 * them; `leadOf` (real) decides Best and the primary; the strip is the real `SourceStrip`. The one
 * stand-in is the sheet's settle clock (the preview drops a click in its first moment; not this file's subject).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { stopNumberOf } from "@/lib/thread-next/stop-number";
import { settleClock } from "../answer-sheet";
import type { GaugeState } from "../answer-gauge";
import { PackAnswer, packHeader, type PackQueue, type PackRow } from "../pack-answer";
import { IDEAS_4, MEAL_PREP_HOOKS, RUN_SOURCE, SEALS_DONE } from "./fixtures/answers";

const realNow = settleClock.now;
beforeEach(() => {
  let t = 0;
  settleClock.now = () => (t += 1000);
});
afterEach(() => {
  settleClock.now = realNow;
  cleanup();
});

const HOOKS = MEAL_PREP_HOOKS.map((b) => b.props.hookLine);

function hookRows(states: GaugeState[], failed: number[] = []): PackRow[] {
  return HOOKS.map((text, i) => ({ key: text, text, state: states[i]!, failed: failed.includes(i) }));
}

const empty: GaugeState = { kind: "empty" };
const done = (value: number): GaugeState => ({ kind: "done", value });

/** The fixture seals, read the way the thread reads them. */
const sealed = HOOKS.map((text) => done(stopNumberOf(SEALS_DONE[text])!));

const rows = () => screen.getAllByRole("listitem");
const primary = (name: RegExp) => screen.getByRole("button", { name });
const pills = () => screen.queryAllByRole("button", { name: /^Test: / });
/** A row's line: the element that holds its whole text (spans, valid inside the row's button). */
const lineOf = (row: HTMLElement, text: string) => [...row.querySelectorAll<HTMLElement>("p, span")].find((el) => el.textContent === text)!;

describe("PackAnswer — hooks", () => {
  it("not tested: '3 hooks', a labelled Test pill on every row, no cost shown, primary 'Test all 3 on your audience'", () => {
    const onSimulateAll = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulate={() => {}} onSimulateAll={onSimulateAll} />);
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/credit/i);
    expect(pills()).toHaveLength(3);
    for (const pill of pills()) expect(pill).toHaveTextContent(/^Test$/);
    const button = primary(/^Test all 3 on your audience$/);
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onSimulateAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Best")).toBeNull();
    // Retired (spec §2.1): the gauge, its pulse glyph on rows, the scale in the header.
    expect(document.querySelector('[data-part="row-status"] svg')).toBeNull();
    expect(screen.queryByText("out of 100")).toBeNull();
  });

  it("rows are numbered from 1 in an ordered list; the numbers are drawn, not read", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    expect(screen.getByRole("list").tagName).toBe("OL");
    const numbers = [...document.querySelectorAll('[data-part="row-number"]')];
    expect(numbers.map((n) => n.textContent)).toEqual(["1", "2", "3"]);
    for (const n of numbers) expect(n).toHaveAttribute("aria-hidden", "true");
  });

  it("a row's Test calls onSimulate with that row's key", () => {
    const onSimulate = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulate={onSimulate} />);
    fireEvent.click(within(rows()[1]!).getByRole("button", { name: /^Test: Stop eating sad desk lunch/ }));
    expect(onSimulate).toHaveBeenCalledWith(HOOKS[1]);
  });

  it.each([
    ["running", [{ kind: "running" }, empty, empty], []],
    ["waiting", [{ kind: "waiting" }, empty, empty], []],
    ["done", [done(30), empty, empty], []],
    ["failed", [empty, empty, empty], [1]],
    ["all done", sealed, []],
  ] as [string, GaugeState[], number[]][])("the header never swaps (%s): still '3 hooks', no 'Would stop to watch', no scale", (_, states, failed) => {
    render(<PackAnswer kind="hook" rows={hookRows(states, failed)} queue={null} />);
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    expect(screen.queryByText("Would stop to watch")).toBeNull();
    expect(screen.queryByText("out of 100")).toBeNull();
  });

  it("one hook: '1 hook', singular", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty]).slice(0, 1)} queue={null} />);
    expect(screen.getByText("1 hook")).toBeInTheDocument();
  });

  it("waiting: 'Waiting', and no Test pill on that row", () => {
    render(<PackAnswer kind="hook" rows={hookRows([{ kind: "waiting" }, empty, empty])} queue={null} onSimulate={() => {}} />);
    expect(within(rows()[0]!).getByText("Waiting")).toBeInTheDocument();
    expect(within(rows()[0]!).queryByRole("button", { name: /^Test: / })).toBeNull();
  });

  it("running: 'Testing' over the thin bar; no control", () => {
    render(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, empty, empty])} queue={null} onSimulate={() => {}} />);
    expect(within(rows()[0]!).getByText("Testing")).toBeInTheDocument();
    expect(rows()[0]!.querySelector('[data-part="test-bar"]')).not.toBeNull();
    expect(within(rows()[0]!).queryByRole("button", { name: /^Test: / })).toBeNull();
  });

  it("done: the number as a chip '45%', named '45% would stop to watch'; never a link", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, done(45)])} queue={null} />);
    const chip = within(rows()[2]!).getByRole("img", { name: "45% would stop to watch" });
    expect(chip).toHaveTextContent(/^45%$/);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("counts only the rows not tested: one done, two to go ('Test the rest')", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, empty])} queue={null} onSimulateAll={() => {}} />);
    expect(primary(/^Test the rest$/)).toBeInTheDocument();
    expect(screen.queryByText(/Test all/)).toBeNull();
  });

  it("queue running: no primary; 'Testing 2 of 3' and its bar", () => {
    render(
      <PackAnswer
        kind="hook"
        rows={hookRows([done(30), { kind: "running" }, { kind: "waiting" }])}
        queue={{ done: 1, total: 3 }}
        onSimulate={() => {}}
        onSimulateAll={() => {}}
        onScript={() => {}}
      />,
    );
    expect(screen.getByText("Testing 2 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Test all|Test the rest|Script/ })).toBeNull();
    expect(screen.getByRole("progressbar", { name: "Testing" })).toHaveAttribute("aria-valuetext", "Testing 2 of 3");
  });

  // Final review V3: the progress line (pt-3 + one 21 line) was 23 px shorter than the 50 px primary on a
  // phone (35 on a desk, where the primary's margin is 20), so the card shrank as a batch began and grew
  // back as it ended. One footer slot now: the same margin, and a box as tall as the primary, the bar centred.
  it("the footer keeps one height through a batch: the primary's margin, and the progress line in a box as tall as the primary", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    const footRow = () => document.querySelector<HTMLElement>('[data-part="pack-foot"]')!.firstElementChild as HTMLElement;
    const margin = footRow().className;
    const height = /\bnext:h-\[(\d+px)\]/.exec(primary(/^Test all 3/).className)?.[1];
    expect(height).toBe("50px");
    rerender(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, { kind: "waiting" }, { kind: "waiting" }])} queue={{ done: 0, total: 3 }} />);
    expect(footRow().className).toBe(margin);
    const box = screen.getByRole("progressbar", { name: "Testing" }).parentElement!;
    expect(box.parentElement).toBe(footRow());
    expect(box).toHaveClass(`min-h-[${height}]`, "items-center");
    expect(box.className).not.toMatch(/(^|\s)(pt|pb|py|mt|mb|my)-/);
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={() => {}} />);
    expect(footRow().className).toBe(margin);
    expect(within(footRow()).getByRole("button", { name: "Script the best" })).toBeInTheDocument();
  });

  it("one test alone: the line says 'Testing', not '1 of 1'", () => {
    render(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, empty, empty])} queue={{ done: 0, total: 1 }} />);
    expect(screen.getByRole("progressbar", { name: "Testing" })).toHaveAttribute("aria-valuetext", "Testing");
    expect(screen.queryByText(/1 of 1/)).toBeNull();
  });

  it("all done with a 15-point lead: 'Best' beside hook 3's number; 'Script the best' scripts row 3", () => {
    const onScript = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={onScript} />);
    expect(screen.getAllByText("Best")).toHaveLength(1);
    const third = within(rows()[2]!);
    expect(third.getByText("Best")).toBeInTheDocument();
    expect(third.getByRole("img", { name: "45% would stop to watch" })).toBeInTheDocument();
    fireEvent.click(primary(/^Script the best$/));
    expect(onScript).toHaveBeenCalledWith(2);
  });

  it("all done with a small lead: 'Ahead' on the row the primary names; 'Script hook 3'", () => {
    const onScript = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([done(30), done(22), done(38)])} queue={null} onScript={onScript} />);
    expect(screen.queryByText("Best")).toBeNull();
    expect(within(rows()[2]!).getByText("Ahead")).toBeInTheDocument();
    fireEvent.click(primary(/^Script hook 3$/));
    expect(onScript).toHaveBeenCalledWith(2);
  });

  it("a tie at the top marks no row; a pack still testing marks none", () => {
    const { unmount } = render(<PackAnswer kind="hook" rows={hookRows([done(40), done(22), done(40)])} queue={null} />);
    expect(document.querySelector('[data-part="lead-tag"]')).toBeNull();
    unmount();
    render(<PackAnswer kind="hook" rows={hookRows([done(40), { kind: "running" }, { kind: "waiting" }])} queue={{ done: 1, total: 3 }} />);
    expect(document.querySelector('[data-part="lead-tag"]')).toBeNull();
  });

  it("a failed row: 'Couldn't test' under its text and the Test pill again", () => {
    const onSimulate = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, done(45)], [1])} queue={null} onSimulate={onSimulate} onSimulateAll={() => {}} />);
    const row = rows()[1]!;
    expect(within(row).getByText("Couldn't test")).toBeInTheDocument();
    const pill = within(row).getByRole("button", { name: /^Test: / });
    expect(pill).toBeEnabled();
    fireEvent.click(pill);
    expect(onSimulate).toHaveBeenCalledWith(HOOKS[1]);
    expect(within(rows()[0]!).queryByText("Couldn't test")).toBeNull();
    expect(primary(/^Test the rest$/)).toBeInTheDocument();
  });

  it("no handlers: the pills and the primary render disabled, nothing throws", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    for (const pill of pills()) expect(pill).toBeDisabled();
    expect(primary(/^Test all 3/)).toBeDisabled();
    cleanup();
    render(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} />);
    expect(primary(/^Script the best$/)).toBeDisabled();
  });

  it("the footer's primary is the card's full width at every size", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    const button = primary(/^Test all 3/);
    expect(button).toHaveClass("w-full");
    expect(button.className).not.toMatch(/w-auto/);
  });

  it("keeps a hyphenated word on one line and the text whole", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    const text = lineOf(rows()[1]!, HOOKS[1]!);
    expect(text).toHaveTextContent(HOOKS[1]!);
    const kept = [...text.querySelectorAll("span")].map((s) => [s.textContent, s.className]);
    expect(kept).toEqual([["3-step", "whitespace-nowrap"]]);
  });

  it("sets the row text in proportional figures", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    expect(lineOf(rows()[0]!, HOOKS[0]!).closest(".proportional-nums")).not.toBeNull();
  });

  it("has no axe violations, not tested and done", async () => {
    const first = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulate={() => {}} onSimulateAll={() => {}} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(first.container)).toHaveNoViolations();
    cleanup();
    const second = render(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={() => {}} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(second.container)).toHaveNoViolations();
  });
});

describe("PackAnswer — ideas", () => {
  const ideaRows = (states: GaugeState[]): PackRow[] =>
    IDEAS_4.map((b, i) => ({ key: b.props.title, text: b.props.title, sub: b.props.angle || null, state: states[i]! }));

  it("one idea: '1 idea', and tested it stays '1 idea'", () => {
    const { rerender } = render(<PackAnswer kind="idea" rows={ideaRows([empty]).slice(0, 1)} queue={null} />);
    expect(screen.getByText("1 idea")).toBeInTheDocument();
    rerender(<PackAnswer kind="idea" rows={ideaRows([done(40)]).slice(0, 1)} queue={null} />);
    expect(screen.getByText("1 idea")).toBeInTheDocument();
  });

  it("the title and its grey line; 'Script idea 1' when idea 1 leads without a 10-point lead", () => {
    const onScript = vi.fn();
    render(<PackAnswer kind="idea" rows={ideaRows([done(40), done(35), done(33), done(31)])} queue={null} onScript={onScript} />);
    const first = rows()[0]!;
    expect(within(first).getByText("The ‘Productivity Porn’ Trap")).toBeInTheDocument();
    expect(within(first).getByText("Aesthetic routines are performative, not functional.")).toBeInTheDocument();
    expect(within(first).getByText("Ahead")).toBeInTheDocument();
    fireEvent.click(primary(/^Script idea 1$/));
    expect(onScript).toHaveBeenCalledWith(0);
  });

  it("four not tested: '4 ideas', 'Test all 4 on your audience', each pill named after its title", () => {
    render(<PackAnswer kind="idea" rows={ideaRows([empty, empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    expect(screen.getByText("4 ideas")).toBeInTheDocument();
    expect(primary(/^Test all 4 on your audience$/)).toBeInTheDocument();
    expect(pills()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Test: Your To-Do List Is a Mood Board" })).toBeInTheDocument();
  });
});

describe("PackAnswer — a row opens its details", () => {
  it("with onOpen each row is ONE button 'Open: <text>' covering the row (no chevron); its Test pill is its own button beside it", () => {
    const onOpen = vi.fn();
    const onSimulate = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([empty, done(22), empty])} queue={null} onSimulate={onSimulate} onOpen={onOpen} />);
    const open = screen.getAllByRole("button", { name: /^Open: / });
    expect(open).toHaveLength(3);
    expect(open[1]).toHaveAttribute("aria-haspopup", "dialog");
    expect(open[1]).toHaveClass("after:absolute", "after:inset-0");
    expect(open[1]!.querySelector("svg")).toBeNull();
    fireEvent.click(open[1]!);
    expect(onOpen).toHaveBeenCalledWith(1, open[1]);
    fireEvent.click(within(rows()[0]!).getByRole("button", { name: /^Test: / }));
    expect(onSimulate).toHaveBeenCalledWith(HOOKS[0]);
    expect(onOpen).toHaveBeenCalledTimes(1);
    for (const b of open) expect(b.querySelector("button, a")).toBeNull();
    for (const pill of pills()) expect(pill.closest('[aria-haspopup="dialog"]')).toBeNull();
  });

  it("the status slot sits above the row's layer and lets every tap through but the pill's", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, { kind: "running" }])} queue={null} onSimulate={() => {}} onOpen={() => {}} />);
    for (const li of rows()) expect(li.querySelector('[data-part="row-status"]')).toHaveClass("pointer-events-none", "relative", "z-[1]");
    expect(within(rows()[1]!).getByRole("button", { name: /^Test: / })).toHaveClass("pointer-events-auto");
    expect(within(rows()[0]!).getByRole("img", { name: "30% would stop to watch" }).closest(".pointer-events-auto")).toBeNull();
  });

  it("the status slot is one fixed box in every state (as tall as the pill, at least as wide as it), so the row never jumps", () => {
    const states: GaugeState[][] = [[empty], [{ kind: "waiting" }], [{ kind: "running" }], [done(45)]];
    const boxes = states.map((s) => {
      const { unmount } = render(<PackAnswer kind="hook" rows={hookRows(s).slice(0, 1)} queue={null} onSimulate={() => {}} onOpen={() => {}} />);
      const slot = rows()[0]!.querySelector<HTMLElement>('[data-part="row-status"]')!;
      const box = [...slot.classList].filter((c) => /^(h-|min-w-|shrink-0$|justify-)/.test(c)).sort();
      unmount();
      return box;
    });
    expect(boxes[0]).toEqual(["h-8", "justify-end", "min-w-14", "shrink-0"]);
    for (const box of boxes) expect(box).toEqual(boxes[0]);
  });

  // Final review V4: at 390 the leader's slot grew from 56 to 94 wide when "Best" landed beside its number,
  // so its text re-wrapped and the row grew a line the moment the batch ended (amendment C: no row jump).
  it("the leader's tag stacks over its number inside the slot's own box, so its row does not re-wrap as 'Best' lands", () => {
    const boxOf = (li: HTMLElement) =>
      [...li.querySelector<HTMLElement>('[data-part="row-status"]')!.classList].filter((c) => /^(h-|min-w-|w-|shrink-0$|justify-)/.test(c)).sort();
    const { rerender } = render(
      <PackAnswer kind="hook" rows={hookRows([done(30), done(22), { kind: "running" }])} queue={{ done: 2, total: 3 }} onOpen={() => {}} />,
    );
    const before = boxOf(rows()[2]!);
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={() => {}} onOpen={() => {}} />);
    const slot = rows()[2]!.querySelector<HTMLElement>('[data-part="row-status"]')!;
    expect(boxOf(rows()[2]!)).toEqual(before);
    expect(before).toEqual(["h-8", "justify-end", "min-w-14", "shrink-0"]);
    const tag = within(slot).getByText("Best");
    const chip = within(slot).getByRole("img", { name: "45% would stop to watch" });
    // One column: the tag over the number, never beside it (beside, the two need 94 of the slot's 56).
    const stack = tag.parentElement!;
    expect(chip.parentElement).toBe(stack);
    expect(stack).toHaveClass("flex-col");
    expect(tag.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Its height: the tag's one 12 line and the chip's 28, nothing between: 40, the content height of the
    // smallest row (an idea's one-line title and grey line, 20 + 20), so it stays inside the row's padding there.
    expect(tag).toHaveClass("leading-3");
    expect(tag.className).not.toMatch(/(^|\s)(h-|min-h-|py-|pt-|pb-|my-|mt-|mb-)/);
    expect(chip).toHaveClass("h-7");
    expect(stack.className).not.toMatch(/(^|\s)(gap-|gap-y-|py-|pt-|pb-)/);
    // The rows keep their 10 above and below.
    expect(rows()[2]).toHaveClass("py-2.5");
  });

  it("the slot is the row button's sibling, never inside it; the number sits with the text, under the row's layer", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, empty], [1])} queue={null} onSimulate={() => {}} onOpen={() => {}} />);
    for (const li of rows()) {
      const open = within(li).getByRole("button", { name: /^Open: / });
      const slot = li.querySelector<HTMLElement>('[data-part="row-status"]')!;
      expect(open.contains(slot)).toBe(false);
      expect(slot.contains(open)).toBe(false);
      expect(open.contains(li.querySelector('[data-part="row-number"]'))).toBe(false);
    }
    // "Couldn't test" is drawn under the row's own text, inside its button; never in the slot.
    const failed = within(rows()[1]!).getByText("Couldn't test");
    expect(within(rows()[1]!).getByRole("button", { name: /^Open: / }).contains(failed)).toBe(true);
    expect(lineOf(rows()[1]!, HOOKS[1]!).compareDocumentPosition(failed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the row's name is its text cut to 60 characters", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onOpen={() => {}} />);
    const name = screen.getAllByRole("button", { name: /^Open: / })[0]!.getAttribute("aria-label")!;
    expect(name.startsWith("Open: I spent $40 on meal prep")).toBe(true);
    expect(name.length).toBeLessThanOrEqual("Open: ".length + 60);
  });

  it("the row's button is described by its number, then the lines its name leaves out: an idea's grey line, 'Couldn't test'", () => {
    const ideas: PackRow[] = IDEAS_4.slice(0, 2).map((b, i) => ({ key: b.props.title, text: b.props.title, sub: b.props.angle, state: empty, failed: i === 1 }));
    render(<PackAnswer kind="idea" rows={ideas} queue={null} onOpen={() => {}} />);
    const [first, second] = screen.getAllByRole("button", { name: /^Open: / });
    expect(first).toHaveAccessibleDescription("Idea 1, Aesthetic routines are performative, not functional.");
    expect(second).toHaveAccessibleDescription("Idea 2, Short sessions stick better. Couldn't test");
    cleanup();
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty], [1])} queue={null} onOpen={() => {}} />);
    const hooks = screen.getAllByRole("button", { name: /^Open: / });
    expect(hooks[1]).toHaveAccessibleDescription("Hook 2, Couldn't test");
    expect(hooks[0]).toHaveAccessibleDescription("Hook 1");
  });

  it("a row with its Test pill (nothing asked yet) is described by its number alone, the live region's noun: never by the pill", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulate={() => {}} onOpen={() => {}} />);
    const opens = screen.getAllByRole("button", { name: /^Open: / });
    expect(opens.map((open) => open.getAttribute("aria-describedby")!.split(" ").length)).toEqual([1, 1, 1]);
    opens.forEach((open, i) => expect(open).toHaveAccessibleDescription(`Hook ${i + 1}`));
    // The name is unchanged, and the drawn number stays out of the tree: the description is how it is heard.
    expect(opens[1]).toHaveAccessibleName(/^Open: Stop eating sad desk lunch/);
    for (const n of document.querySelectorAll('[data-part="row-number"]')) expect(n).toHaveAttribute("aria-hidden", "true");
    // The words are held once, hidden, outside the rows.
    const ordinal = document.getElementById(opens[1]!.getAttribute("aria-describedby")!)!;
    expect(ordinal.closest("[hidden]")).not.toBeNull();
    expect(ordinal.closest("li")).toBeNull();
    cleanup();
    render(<PackAnswer kind="idea" rows={IDEAS_4.slice(0, 2).map((b) => ({ key: b.props.title, text: b.props.title, state: empty }))} queue={null} onSimulate={() => {}} onOpen={() => {}} />);
    expect(screen.getAllByRole("button", { name: /^Open: / })[1]).toHaveAccessibleDescription("Idea 2");
  });

  it("the row's button is described by its number and its status, so its result is read with it (the chip is not focusable); never by the pill", () => {
    render(
      <PackAnswer kind="hook" rows={hookRows([done(30), { kind: "running" }, { kind: "waiting" }])} queue={null} onSimulate={() => {}} onOpen={() => {}} />,
    );
    const [first, second, third] = screen.getAllByRole("button", { name: /^Open: / });
    expect(first).toHaveAccessibleDescription("Hook 1, 30% would stop to watch");
    expect(second).toHaveAccessibleDescription("Hook 2, Testing");
    expect(third).toHaveAccessibleDescription("Hook 3, Waiting");
    // Its words are held once, hidden, outside the rows: no row's text says "Testing" twice.
    const words = document.getElementById(second!.getAttribute("aria-describedby")!.split(" ").at(-1)!)!;
    expect(words).toHaveTextContent(/^Testing$/);
    expect(words.closest("[hidden]")).not.toBeNull();
    expect(words.closest("li")).toBeNull();
    expect(within(rows()[1]!).getAllByText("Testing")).toHaveLength(1);
    cleanup();
    render(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onOpen={() => {}} />);
    expect(screen.getAllByRole("button", { name: /^Open: / })[2]).toHaveAccessibleDescription("Hook 3, Best: 45% would stop to watch");
    cleanup();
    render(<PackAnswer kind="idea" rows={IDEAS_4.slice(0, 1).map((b) => ({ key: b.props.title, text: b.props.title, sub: b.props.angle, state: done(40) }))} queue={null} onOpen={() => {}} />);
    expect(screen.getByRole("button", { name: /^Open: / })).toHaveAccessibleDescription(
      "Idea 1, Aesthetic routines are performative, not functional. 40% would stop to watch",
    );
  });

  it("without onOpen: no row button", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    expect(screen.queryAllByRole("button", { name: /^Open: / })).toHaveLength(0);
  });

  it("has no axe violations with the rows as buttons", async () => {
    const { container } = render(
      <PackAnswer kind="hook" rows={hookRows([empty, done(22), { kind: "running" }])} queue={null} onSimulate={() => {}} onSimulateAll={() => {}} onOpen={() => {}} />,
    );
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PackAnswer — says a result as it lands (one polite region for the card)", () => {
  const news = () => document.querySelectorAll<HTMLElement>('[aria-live="polite"]');

  it("one region, in the card, drawn but not seen, and empty on its first render even when rows are already done", () => {
    render(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onOpen={() => {}} />);
    expect(news()).toHaveLength(1);
    const region = news()[0]!;
    expect(region.closest('[data-answer="card"]')).not.toBeNull();
    expect(region).toHaveClass("sr-only");
    expect(region).toBeEmptyDOMElement();
  });

  it("a result that lands: 'Hook 2: 41% would stop to watch'", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([done(30), { kind: "running" }, empty])} queue={null} />);
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(<PackAnswer kind="hook" rows={hookRows([done(30), done(41), empty])} queue={null} />);
    expect(news()[0]).toHaveTextContent(/^Hook 2: 41% would stop to watch$/);
    // A rerender that changes nothing says nothing new.
    rerender(<PackAnswer kind="hook" rows={hookRows([done(30), done(41), empty])} queue={null} />);
    expect(news()[0]).toHaveTextContent(/^Hook 2: 41% would stop to watch$/);
  });

  it("a test that fails: 'Hook 2: couldn't test'; the next test clears it, so the same words can be said again", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([empty, { kind: "running" }, empty])} queue={null} />);
    rerender(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty], [1])} queue={null} />);
    expect(news()[0]).toHaveTextContent(/^Hook 2: couldn't test$/);
    rerender(<PackAnswer kind="hook" rows={hookRows([empty, { kind: "running" }, empty])} queue={null} />);
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty], [1])} queue={null} />);
    expect(news()[0]).toHaveTextContent(/^Hook 2: couldn't test$/);
  });

  it("the queue moving on (waiting to running) keeps the last result's words; they are not cut short", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, { kind: "waiting" }, empty])} queue={{ done: 0, total: 2 }} />);
    rerender(<PackAnswer kind="hook" rows={hookRows([done(30), { kind: "waiting" }, empty])} queue={{ done: 1, total: 2 }} />);
    expect(news()[0]).toHaveTextContent(/^Hook 1: 30% would stop to watch$/);
    rerender(<PackAnswer kind="hook" rows={hookRows([done(30), { kind: "running" }, empty])} queue={{ done: 1, total: 2 }} />);
    expect(news()[0]).toHaveTextContent(/^Hook 1: 30% would stop to watch$/);
  });

  it("an idea says 'Idea'; two that land together are said together", () => {
    const ideaRows = (states: GaugeState[]): PackRow[] => IDEAS_4.map((b, i) => ({ key: b.props.title, text: b.props.title, state: states[i]! }));
    const { rerender } = render(<PackAnswer kind="idea" rows={ideaRows([{ kind: "running" }, { kind: "waiting" }, empty, empty])} queue={null} />);
    rerender(<PackAnswer kind="idea" rows={ideaRows([done(40), done(35), empty, empty])} queue={null} />);
    expect(news()[0]).toHaveTextContent(/^Idea 1: 40% would stop to watch\. Idea 2: 35% would stop to watch$/);
  });
});

describe("PackAnswer — built on one video (spec 2026-12-07 §2.1)", () => {
  // The shared fixture's address is relative ("Open the original"); the platform's name needs its own.
  const TIKTOK_RUN_SOURCE = { ...RUN_SOURCE, videoUrl: "https://www.tiktok.com/@mealprep.daily/video/7400000000000000001" };

  it("the header '3 hooks' first, then the strip, then the rows (no hairline over the first): one button 'Built on @handle' with the proof line and their opening", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} source={RUN_SOURCE} onOpen={() => {}} />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    expect(strip.closest('[data-answer="card"]')).not.toBeNull();
    const header = screen.getByText("3 hooks");
    expect(header.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const firstRow = document.querySelector('[data-row="0"]')!;
    expect(strip.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(firstRow.closest("ol")!.className).toContain("[&>li:first-child]:border-t-0");
    expect(within(strip).getByText("14× their followers · 2.1M views")).toBeInTheDocument();
    expect(within(strip).getByText("“Stop meal prepping on Sundays. Do this instead.”")).toBeInTheDocument();
  });

  it("rows carry no line of their own under it", () => {
    const withLines = hookRows([empty, empty, empty]).map((r) => ({ ...r, proof: { cover: null, line: "@mealprep.daily · 2.1M views" } }));
    render(<PackAnswer kind="hook" rows={withLines} queue={null} source={RUN_SOURCE} onOpen={() => {}} />);
    expect(document.querySelectorAll('[data-part="row-proof"]')).toHaveLength(0);
    // Described by its number alone: no line of its own there either.
    screen.getAllByRole("button", { name: /^Open: / }).forEach((open, i) => expect(open).toHaveAccessibleDescription(`Hook ${i + 1}`));
  });

  it("the header's words: the count, singular for one, the same with a source or without", () => {
    expect(packHeader("hook", 5)).toBe("5 hooks");
    expect(packHeader("hook", 1)).toBe("1 hook");
    expect(packHeader("idea", 4)).toBe("4 ideas");
    expect(packHeader("idea", 1)).toBe("1 idea");
    render(<PackAnswer kind="idea" rows={IDEAS_4.map((b) => ({ key: b.props.title, text: b.props.title, sub: b.props.angle, state: empty }))} queue={null} source={RUN_SOURCE} />);
    expect(screen.getByText("4 ideas")).toBeInTheDocument();
  });

  it("its tap opens the in-app preview over the pack, with no Remix", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} source={TIKTOK_RUN_SOURCE} />);
    fireEvent.click(screen.getByRole("button", { name: "Built on @mealprep.daily" }));
    const dialog = screen.getByRole("dialog", { name: "“Stop meal prepping on Sundays. Do this instead.”" });
    expect(within(dialog).getByRole("link", { name: /Open on TikTok/ })).toHaveAttribute("href", TIKTOK_RUN_SOURCE.videoUrl);
    expect(within(dialog).queryByRole("button", { name: /Remix/ })).toBeNull();
  });

  it("no source (an old pack): no strip, the plain count, the row's own line as before", () => {
    const withLine = hookRows([empty, empty, empty]).map((r, i) => (i === 0 ? { ...r, proof: { cover: null, line: "@dij.arc · 21K views" } } : r));
    render(<PackAnswer kind="hook" rows={withLine} queue={null} />);
    expect(screen.queryByRole("button", { name: /^Built on / })).toBeNull();
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    expect(document.querySelectorAll('[data-part="row-proof"]')).toHaveLength(1);
  });

  it("has no axe violations with the strip", async () => {
    const { container } = render(<PackAnswer kind="hook" rows={hookRows([empty, done(30), empty])} queue={null} source={RUN_SOURCE} onSimulate={() => {}} onOpen={() => {}} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

// Thread depth §3.3: under a hook's line, the video it is built on.
describe("PackAnswer — a hook shows the video it is built on", () => {
  const PROOF = { cover: "/covers/c8.jpg", line: "@dij.arc · 21K views" };
  const withProof = (proofs: (PackRow["proof"] | undefined)[], states: GaugeState[] = [empty, empty, empty]): PackRow[] =>
    hookRows(states).map((r, i) => (proofs[i] === undefined ? r : { ...r, proof: proofs[i] }));
  const proofOf = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-part="row-proof"]');
  /** A render's markup, React's `useId` values (which differ from one render to the next) blanked. */
  const markup = (root: HTMLElement) => root.innerHTML.replace(/_r_[0-9a-z]+_|«[^»]*»|:r[0-9a-z]+:/g, "ID");

  it("under the line, 6 apart: the cover (16 by 22, radius 4, cropped, no alt) and '@handle · 21K views' (13 / 18, secondary, one line)", () => {
    render(<PackAnswer kind="hook" rows={withProof([PROOF])} queue={null} />);
    const row = rows()[0]!;
    const proof = proofOf(row)!;
    expect(lineOf(row, HOOKS[0]!).compareDocumentPosition(proof) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(proof).toHaveClass("mt-1.5", "flex", "items-center", "gap-[7px]");
    const img = proof.querySelector("img")!;
    expect(img).toHaveAttribute("src", "/covers/c8.jpg");
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveClass("h-[22px]", "w-4", "rounded-xs", "object-cover", "shrink-0");
    const line = within(proof).getByText("@dij.arc · 21K views");
    expect(line).toHaveClass("truncate", "text-meta", "leading-[18px]", "text-foreground-secondary", "min-w-0");
    // Only the rows that have one.
    expect(proofOf(rows()[1]!)).toBeNull();
    expect(proofOf(rows()[2]!)).toBeNull();
  });

  it("without a cover: the words alone", () => {
    render(<PackAnswer kind="hook" rows={withProof([{ cover: null, line: "@creator_one · 854K views" }])} queue={null} />);
    const proof = proofOf(rows()[0]!)!;
    expect(proof.querySelector("img")).toBeNull();
    expect(proof).toHaveTextContent(/^@creator_one · 854K views$/);
  });

  it("without views: '@handle' alone", () => {
    render(<PackAnswer kind="hook" rows={withProof([{ cover: "/covers/c8.jpg", line: "@creator_one" }])} queue={null} />);
    expect(proofOf(rows()[0]!)).toHaveTextContent(/^@creator_one$/);
  });

  it("a cover that does not load leaves no broken picture: the words stay", () => {
    render(<PackAnswer kind="hook" rows={withProof([PROOF])} queue={null} />);
    const proof = proofOf(rows()[0]!)!;
    fireEvent.error(proof.querySelector("img")!);
    expect(proof.querySelector("img")).toBeNull();
    expect(proof).toHaveTextContent("@dij.arc · 21K views");
  });

  it("a stored cover is asked for as its small copy, then as the original, then the words alone", () => {
    const stored = "https://x.supabase.co/storage/v1/object/public/covers/corpus/tiktok/7526979104285953336.jpg";
    render(<PackAnswer kind="hook" rows={withProof([{ cover: stored, line: "@_thereal4u · 2.8M views" }])} queue={null} />);
    const proof = proofOf(rows()[0]!)!;
    expect(proof.querySelector("img")).toHaveAttribute(
      "src",
      "https://x.supabase.co/storage/v1/object/public/covers/thumbs/corpus/tiktok/7526979104285953336.webp",
    );
    fireEvent.error(proof.querySelector("img")!);
    expect(proof.querySelector("img")).toHaveAttribute("src", stored);
    fireEvent.error(proof.querySelector("img")!);
    expect(proof.querySelector("img")).toBeNull();
    expect(proof).toHaveTextContent("@_thereal4u · 2.8M views");
  });

  it("without proof (absent or null): nothing, the row's markup as today", () => {
    const { container: today } = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onOpen={() => {}} />);
    const before = markup(today);
    cleanup();
    const { container } = render(<PackAnswer kind="hook" rows={withProof([null, null, null])} queue={null} onOpen={() => {}} />);
    expect(container.querySelector('[data-part="row-proof"]')).toBeNull();
    expect(markup(container)).toBe(before);
  });

  it("the row's button is described by its number, then the line (and then 'Couldn't test'); its name is still the hook", () => {
    render(<PackAnswer kind="hook" rows={withProof([PROOF, PROOF]).map((r, i) => ({ ...r, failed: i === 1 }))} queue={null} onOpen={() => {}} />);
    const [first, second, third] = screen.getAllByRole("button", { name: /^Open: / });
    expect(first).toHaveAccessibleName(/^Open: I spent \$40/);
    expect(first).toHaveAccessibleDescription("Hook 1, @dij.arc · 21K views");
    expect(second).toHaveAccessibleDescription("Hook 2, @dij.arc · 21K views Couldn't test");
    expect(third).toHaveAccessibleDescription("Hook 3");
    // The line is part of the row's one button, not a link or a control of its own.
    expect(first!.contains(proofOf(rows()[0]!))).toBe(true);
    expect(proofOf(rows()[0]!)!.querySelector("a, button")).toBeNull();
  });

  it("a waiting row keeps the line as it is (secondary ink already)", () => {
    render(<PackAnswer kind="hook" rows={withProof([PROOF, PROOF], [{ kind: "waiting" }, empty, empty])} queue={null} />);
    const waiting = within(proofOf(rows()[0]!)!).getByText(PROOF.line);
    const resting = within(proofOf(rows()[1]!)!).getByText(PROOF.line);
    expect(waiting.className).toBe(resting.className);
  });

  it("idea rows are unchanged: a proof given to one shows nothing", () => {
    const ideas: PackRow[] = IDEAS_4.map((b) => ({ key: b.props.title, text: b.props.title, sub: b.props.angle, state: empty }));
    const { container: today } = render(<PackAnswer kind="idea" rows={ideas} queue={null} onOpen={() => {}} />);
    const before = markup(today);
    cleanup();
    const { container } = render(<PackAnswer kind="idea" rows={ideas.map((r) => ({ ...r, proof: PROOF }))} queue={null} onOpen={() => {}} />);
    expect(container.querySelector('[data-part="row-proof"]')).toBeNull();
    expect(markup(container)).toBe(before);
  });

  it("has no axe violations with the proven video on a row", async () => {
    const { container } = render(<PackAnswer kind="hook" rows={withProof([PROOF, { cover: null, line: "@creator_one" }])} queue={null} onOpen={() => {}} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

// Thread feel §4.3: inside a landing (`[data-thread-landing] .land`) the rows come in one after another, the
// button after the last; the card itself takes its height at once. Outside a landing `land` is inert.
describe("PackAnswer — its places in a landing", () => {
  const iOf = (el: Element | null) => (el as HTMLElement | null)?.style.getPropertyValue("--i") ?? null;

  it("each row is `land` at its index, the button's row the next", () => {
    const { container } = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    expect(container.querySelector('[data-answer="card"]')).not.toHaveClass("land");
    for (const row of rows()) expect(row).toHaveClass("land");
    expect(rows().map(iOf)).toEqual(["0", "1", "2"]);
    expect(iOf(primary(/^Test all 3/).closest(".land"))).toBe("3");
  });

  it("past ten rows the rest come in with the tenth, and the button after it", () => {
    const many: PackRow[] = Array.from({ length: 12 }, (_, i) => ({ key: `Hook number ${i}`, text: `Hook number ${i}`, state: empty }));
    render(<PackAnswer kind="hook" rows={many} queue={null} onSimulateAll={() => {}} />);
    expect(rows().map(iOf)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "9", "9"]);
    expect(iOf(primary(/^Test all 12/).closest(".land"))).toBe("10");
  });

  it("the button's place is one element whatever it holds, so a later change is not landed again", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    const place = primary(/^Test all 3/).closest(".land");
    expect(place).not.toBeNull();
    rerender(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, { kind: "waiting" }, { kind: "waiting" }])} queue={{ done: 0, total: 3 }} />);
    expect(screen.getByRole("progressbar").closest(".land")).toBe(place);
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={() => {}} />);
    expect(primary(/Script the best/).closest(".land")).toBe(place);
  });
});

// Final review F1: a press that starts a test takes its control away (the pill becomes "Waiting", "Test all"
// the progress line). Focus must not fall to the page with it, and must never be taken later by a press
// the queue refused.
describe("PackAnswer — focus when the pressed control leaves", () => {
  /** The queue as the thread holds it: a press moves rows on, unless the queue refuses. `start` moves row 1
   *  on from outside the card (another surface's press). `before` runs first in every press. */
  function Queued({ refuses = false, before }: { refuses?: boolean; before?: () => void }) {
    const [states, setStates] = useState<GaugeState[]>([empty, empty, empty]);
    const [queue, setQueue] = useState<PackQueue | null>(null);
    const startRow = (key: string) => setStates((s) => s.map((st, i) => (HOOKS[i] === key ? { kind: "running" } : st)));
    return (
      <>
        <button type="button">Elsewhere</button>
        <button type="button" onClick={() => startRow(HOOKS[0]!)}>
          Start hook 1 from outside
        </button>
        <PackAnswer
          kind="hook"
          rows={hookRows(states)}
          queue={queue}
          onSimulate={(key) => {
            before?.();
            if (!refuses) startRow(key);
          }}
          onSimulateAll={() => {
            before?.();
            if (refuses) return;
            setStates([{ kind: "running" }, { kind: "waiting" }, { kind: "waiting" }]);
            setQueue({ done: 0, total: 3 });
          }}
          onOpen={() => {}}
        />
      </>
    );
  }
  const openOf = (i: number) => within(rows()[i]!).getByRole("button", { name: /^Open: / });
  const pillOf = (i: number) => within(rows()[i]!).getByRole("button", { name: /^Test: / });
  const foot = () => document.querySelector<HTMLElement>('[data-part="pack-foot"]')!;

  it("a row's Test: the pill leaves, and focus goes to that row's Open button (a place that stays), unringed", () => {
    render(<Queued />);
    const pill = pillOf(1);
    pill.focus();
    fireEvent.click(pill);
    expect(pill.isConnected).toBe(false);
    expect(document.activeElement).toBe(openOf(1));
    expect(openOf(1)).toHaveAccessibleDescription(/^Hook 2, Testing$/);
  });

  it("Test all: the button leaves, and focus goes to the footer's place, which holds the progress line", () => {
    render(<Queued />);
    const all = primary(/^Test all 3 on your audience$/);
    all.focus();
    fireEvent.click(all);
    expect(all.isConnected).toBe(false);
    expect(document.activeElement).toBe(foot());
    expect(foot()).toHaveAttribute("tabindex", "-1");
    expect(foot().style.outline).toMatch(/^none/);
    expect(within(foot()).getByRole("progressbar", { name: "Testing" })).toBeInTheDocument();
  });

  it("a press the queue refuses: the pill stays and so does focus; later, nothing takes it", () => {
    render(<Queued refuses />);
    const pill = pillOf(0);
    pill.focus();
    fireEvent.click(pill);
    expect(pill.isConnected).toBe(true);
    expect(document.activeElement).toBe(pill);
    // The creator moves on (focus back on the page); the row then starts from somewhere else.
    pill.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole("button", { name: "Start hook 1 from outside" }));
    expect(within(rows()[0]!).queryByRole("button", { name: /^Test: / })).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("Test all refused: the button stays and so does focus", () => {
    render(<Queued refuses />);
    const all = primary(/^Test all 3 on your audience$/);
    all.focus();
    fireEvent.click(all);
    expect(document.activeElement).toBe(all);
  });

  it("focus already moved elsewhere before the pill left: it is not taken back", () => {
    render(<Queued before={() => screen.getByRole("button", { name: "Elsewhere" }).focus()} />);
    const pill = pillOf(2);
    pill.focus();
    fireEvent.click(pill);
    expect(pill.isConnected).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  });
});
