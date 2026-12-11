/** @vitest-environment happy-dom */

/**
 * PackAnswer — the hook and idea pack (spec 2026-12-07 §2.1; redesigned with the owner 2026-12-10,
 * `.scratch/sc/SPEC.md` PR A rule 4), rendered for real from the drawing's fixtures. The numbers come from the fixture seals through the real `stopNumberOf`, as the thread reads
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
/** The per-row Test pills the 2026-12-07 card had: none since the owner's 2026-12-10 ruling. */
const pills = () => screen.queryAllByRole("button", { name: /^Test: / });
/** The header's right-hand words: the card's one progress indicator. */
const headerStatus = () => document.querySelector<HTMLElement>('[data-part="pack-status"]');
/** A row's trailing column. */
const columnOf = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-part="row-status"]')!;
/** Attila's pick on hook 1 (rank 1 with a usable reason), as the hooks writer sends it. */
const picked = (states: GaugeState[], failed: number[] = []): PackRow[] =>
  hookRows(states, failed).map((r, i) => ({ ...r, rank: i + 1, why: i === 0 ? "Everyone has wasted money on food, so you want the cheap fix." : null }));
/** A row's line: the element that holds its whole text (spans, valid inside the row's button). */
const lineOf = (row: HTMLElement, text: string) => [...row.querySelectorAll<HTMLElement>("p, span")].find((el) => el.textContent === text)!;

describe("PackAnswer — hooks", () => {
  // Owner 2026-12-10, reversing the 2026-12-07 ruling "a labelled Test control per row": no row carries a Test;
  // a hook's own test is in its sheet, the pack's in its foot.
  it("not tested: '3 hooks', no control on any row, nothing in the header's right, no cost shown, the primary 'Test all 3'", () => {
    const onSimulateAll = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulateAll={onSimulateAll} />);
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/credit/i);
    expect(pills()).toHaveLength(0);
    for (const row of rows()) expect(within(row).queryAllByRole("button")).toHaveLength(0);
    expect(headerStatus()).toBeEmptyDOMElement();
    const button = primary(/^Test all 3$/);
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

  it("a pack of one says 'Test', not 'Test all 1'", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty]).slice(0, 1)} queue={null} onSimulateAll={() => {}} />);
    expect(primary(/^Test$/)).toBeInTheDocument();
    expect(screen.queryByText(/Test all/)).toBeNull();
  });

  it("Attila's pick, not tested: 'Pick' in that row's column alone, the row the line under the pack names", () => {
    render(<PackAnswer kind="hook" rows={picked([empty, empty, empty])} queue={null} />);
    expect(within(columnOf(rows()[0]!)).getByText("Pick")).toHaveAttribute("data-part", "pick-tag");
    expect(screen.getAllByText("Pick")).toHaveLength(1);
  });

  it("the pick goes as its row is asked for or tested, and with no usable reason (no line) there is none; ideas have none", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={picked([{ kind: "waiting" }, empty, empty])} queue={null} />);
    expect(screen.queryByText("Pick")).toBeNull();
    rerender(<PackAnswer kind="hook" rows={picked([done(30), empty, empty])} queue={null} />);
    expect(screen.queryByText("Pick")).toBeNull();
    rerender(<PackAnswer kind="hook" rows={picked([empty, empty, empty], [0])} queue={null} />);
    expect(screen.queryByText("Pick")).toBeNull();
    expect(within(columnOf(rows()[0]!)).getByText("Couldn't test")).toBeInTheDocument();
    rerender(<PackAnswer kind="hook" rows={picked([empty, empty, empty]).map((r) => ({ ...r, why: "ok." }))} queue={null} />);
    expect(screen.queryByText("Pick")).toBeNull();
    cleanup();
    render(
      <PackAnswer kind="idea" rows={IDEAS_4.map((b, i) => ({ key: b.props.title, text: b.props.title, state: empty, rank: i + 1, why: "A reason long enough to show." }))} queue={null} />,
    );
    expect(screen.queryByText("Pick")).toBeNull();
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

  // Owner 2026-12-10: a waiting row was dimmed; now nothing in its column, and its words keep their ink.
  it("waiting: nothing drawn in its column, and its words in the same ink as a row at rest", () => {
    render(<PackAnswer kind="hook" rows={hookRows([{ kind: "waiting" }, empty, empty])} queue={null} />);
    expect(columnOf(rows()[0]!).textContent).toBe("");
    expect(within(rows()[0]!).queryByRole("button")).toBeNull();
    expect(lineOf(rows()[0]!, HOOKS[0]!).className).toBe(lineOf(rows()[1]!, HOOKS[1]!).className);
    expect(lineOf(rows()[0]!, HOOKS[0]!)).toHaveClass("text-foreground");
  });

  it("running: the thin bar alone in its column (the header says 'Testing'); no control", () => {
    render(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, empty, empty])} queue={{ done: 0, total: 1 }} />);
    expect(columnOf(rows()[0]!).querySelector('[data-part="test-bar"]')).not.toBeNull();
    expect(columnOf(rows()[0]!).textContent).toBe("");
    expect(headerStatus()).toHaveTextContent(/^Testing$/);
    expect(within(rows()[0]!).queryByRole("button")).toBeNull();
  });

  it("done: the number as plain text '45%' in the secondary ink, named '45% would stop to watch'; never a link", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, done(45)])} queue={null} />);
    const number = within(rows()[2]!).getByRole("img", { name: "45% would stop to watch" });
    expect(number).toHaveTextContent(/^45%$/);
    expect(number).toHaveClass("text-foreground-secondary", "tabular-nums");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  // Finding 6 (2026-12-10): "30%" stood on the card with no unit. The header says what the numbers mean.
  it("the header's right: nothing before a test, 'would stop to watch' once a number exists (one row is enough)", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    expect(headerStatus()).toBeEmptyDOMElement();
    expect(screen.queryByRole("progressbar")).toBeNull();
    rerender(<PackAnswer kind="hook" rows={hookRows([done(30), empty, empty])} queue={null} />);
    expect(headerStatus()).toHaveTextContent(/^would stop to watch$/);
    expect(headerStatus()!.closest('[data-answer="card"]')).not.toBeNull();
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} />);
    expect(headerStatus()).toHaveTextContent(/^would stop to watch$/);
    // The left still names the card, in the ink, 15 / 560.
    expect(screen.getByText("3 hooks")).toHaveClass("text-ui", "font-[560]", "text-foreground");
  });

  it("counts only the rows not tested: one done, two to go ('Test the rest')", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, empty])} queue={null} onSimulateAll={() => {}} />);
    expect(primary(/^Test the rest$/)).toBeInTheDocument();
    expect(screen.queryByText(/Test all/)).toBeNull();
  });

  it("queue running: no primary; the header says 'Testing 2 of 3', the card's one progress indicator", () => {
    render(
      <PackAnswer
        kind="hook"
        rows={hookRows([done(30), { kind: "running" }, { kind: "waiting" }])}
        queue={{ done: 1, total: 3 }}
        onSimulateAll={() => {}}
        onScript={() => {}}
      />,
    );
    expect(headerStatus()).toHaveTextContent(/^Testing 2 of 3$/);
    expect(screen.queryByRole("button", { name: /Test all|Test the rest|Script/ })).toBeNull();
    const progress = screen.getByRole("progressbar", { name: "Testing" });
    expect(progress).toBe(headerStatus());
    expect(progress).toHaveAttribute("aria-valuetext", "Testing 2 of 3");
    expect(progress).toHaveAttribute("aria-valuenow", "1");
    expect(progress).toHaveAttribute("aria-valuemax", "3");
    // One indicator: the header's words. No bar in the foot (the rows' small bars are each row's own state).
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    expect(document.querySelector<HTMLElement>('[data-part="pack-foot"]')).toBeEmptyDOMElement();
  });

  // The 2026-12-07 card held the progress line in the button's place so the card kept one height (final
  // review V3); the redesign has ONE progress indicator, the header's words, and the foot holds nothing while
  // a queue runs (owner 2026-12-10). The foot's row keeps one margin for whichever button it holds.
  it("through a batch: the foot holds the primary, nothing, then 'Script the best', in one row with one margin", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    const foot = () => document.querySelector<HTMLElement>('[data-part="pack-foot"]')!;
    const margin = (foot().firstElementChild as HTMLElement).className;
    expect(margin).toContain("mt-3");
    rerender(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, { kind: "waiting" }, { kind: "waiting" }])} queue={{ done: 0, total: 3 }} />);
    expect(foot()).toBeEmptyDOMElement();
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={() => {}} />);
    expect((foot().firstElementChild as HTMLElement).className).toBe(margin);
    expect(within(foot()).getByRole("button", { name: "Script the best" })).toBeInTheDocument();
  });

  it("one test alone: the header says 'Testing', not '1 of 1'", () => {
    render(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, empty, empty])} queue={{ done: 0, total: 1 }} />);
    expect(screen.getByRole("progressbar", { name: "Testing" })).toHaveAttribute("aria-valuetext", "Testing");
    expect(headerStatus()).toHaveTextContent(/^Testing$/);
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

  it("a failed row: 'Couldn't test' in its column, no pill; the retry is the foot's 'Test the rest' (and Test in its sheet)", () => {
    const onSimulateAll = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, done(45)], [1])} queue={null} onSimulateAll={onSimulateAll} />);
    const row = rows()[1]!;
    expect(within(columnOf(row)).getByText("Couldn't test")).toBeInTheDocument();
    expect(within(row).queryByRole("button")).toBeNull();
    expect(within(rows()[0]!).queryByText("Couldn't test")).toBeNull();
    fireEvent.click(primary(/^Test the rest$/));
    expect(onSimulateAll).toHaveBeenCalledTimes(1);
  });

  it("no handlers: the primary renders disabled, nothing throws", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    expect(primary(/^Test all 3/)).toBeDisabled();
    cleanup();
    render(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} />);
    expect(primary(/^Script the best$/)).toBeDisabled();
  });

  // Owner 2026-12-10: the pack stops using `wide` (a 50 tall near-white bar across the card, louder than the
  // hooks it acts on): its primary is the shared one, as wide as its words at the card's start, with no arrow.
  it("the foot's primary is as wide as its words at the card's start, at every size, with no arrow", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    const button = primary(/^Test all 3/);
    expect(button).toHaveClass("w-fit", "h-10");
    expect(button).not.toHaveClass("w-full");
    expect(button.querySelector('[data-part="action-icon"]')).not.toBeNull();
    expect(button.lastElementChild).toHaveTextContent("Test all 3");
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
    const first = render(<PackAnswer kind="hook" rows={picked([empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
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

  it("four not tested: '4 ideas', 'Test all 4', no control on a row", () => {
    render(<PackAnswer kind="idea" rows={ideaRows([empty, empty, empty, empty])} queue={null} onSimulateAll={() => {}} />);
    expect(screen.getByText("4 ideas")).toBeInTheDocument();
    expect(primary(/^Test all 4$/)).toBeInTheDocument();
    expect(pills()).toHaveLength(0);
    for (const row of rows()) expect(within(row).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("PackAnswer — a row opens its details", () => {
  it("with onOpen each row is ONE button 'Open: <text>' covering the row, the only control in it; the chevron says it opens", () => {
    const onOpen = vi.fn();
    render(<PackAnswer kind="hook" rows={hookRows([empty, done(22), { kind: "running" }])} queue={null} onOpen={onOpen} />);
    const open = screen.getAllByRole("button", { name: /^Open: / });
    expect(open).toHaveLength(3);
    expect(open[1]).toHaveAttribute("aria-haspopup", "dialog");
    expect(open[1]).toHaveClass("after:absolute", "after:inset-0");
    fireEvent.click(open[1]!);
    expect(onOpen).toHaveBeenCalledWith(1, open[1]);
    rows().forEach((li, i) => {
      expect(within(li).getAllByRole("button")).toEqual([open[i]]);
      // The chevron: 14, muted, the row's last part, outside the button (its ::after covers it), hidden.
      const chevron = li.querySelector<SVGElement>('[data-part="row-chevron"]')!;
      expect(li.lastElementChild).toBe(chevron);
      expect(chevron).toHaveAttribute("width", "14");
      expect(chevron).toHaveAttribute("aria-hidden", "true");
      expect(chevron).toHaveClass("text-foreground-muted");
      expect(open[i]!.contains(chevron)).toBe(false);
    });
    for (const b of open) expect(b.querySelector("button, a")).toBeNull();
  });

  it("without onOpen a row opens nothing, so it draws no chevron", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    expect(document.querySelector('[data-part="row-chevron"]')).toBeNull();
  });

  it("the trailing column holds no control and sits under the row's layer: a tap anywhere on the row opens it", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, { kind: "running" }], [1])} queue={null} onOpen={() => {}} />);
    for (const li of rows()) {
      const column = columnOf(li);
      expect(column.querySelector("button, a, [tabindex]")).toBeNull();
      // Not positioned, so the button's ::after (positioned, in the li) paints over it and takes the tap.
      expect(column.className).not.toMatch(/(^|\s)(relative|absolute|z-)/);
      expect(column.closest(".pointer-events-auto")).toBeNull();
    }
  });

  // Lead's ruling 2026-12-10 (after the first phone captures): an untested pack reserved the 84 column on every
  // row, a hook 198 wide on a 390 phone and a gap before each chevron. No column until a test state exists.
  it("an untested pack draws no column: the text runs to the chevron, and only the pick's 'Pick' sits before it, at its own width", () => {
    render(<PackAnswer kind="hook" rows={picked([empty, empty, empty])} queue={null} onOpen={() => {}} />);
    const [first, second, third] = rows();
    const pick = columnOf(first!);
    expect(pick).toHaveTextContent(/^Pick$/);
    expect([...pick.classList].some((c) => c.startsWith("w-"))).toBe(false);
    expect(pick.nextElementSibling).toBe(first!.querySelector('[data-part="row-chevron"]'));
    for (const li of [second!, third!]) {
      expect(li.querySelector('[data-part="row-status"]')).toBeNull();
      // The text's block is the one before the chevron.
      expect(li.querySelector('[data-part="row-chevron"]')!.previousElementSibling).toBe(li.firstElementChild);
    }
    cleanup();
    // Ideas the same: no column, and no pick.
    render(<PackAnswer kind="idea" rows={IDEAS_4.map((b) => ({ key: b.props.title, text: b.props.title, state: empty }))} queue={null} onOpen={() => {}} />);
    expect(document.querySelectorAll('[data-part="row-status"]')).toHaveLength(0);
  });

  // PR A rule 4: once any row has a test state, one fixed width in every state, sized for "Best 100%", so the
  // text never changes width again.
  it("from the first test state on, every row holds the one fixed column, in every state (Pick, waiting, running, a number, Best, failed)", () => {
    const cases: [GaugeState, { failed?: boolean; best?: boolean }][] = [
      [empty, {}],
      [{ kind: "waiting" }, {}],
      [{ kind: "running" }, {}],
      [done(45), {}],
      [done(100), { best: true }],
      [empty, { failed: true }],
    ];
    const shapes = cases.map(([state, { failed, best }]) => {
      // A row already tested, so the pack has a test state whatever row 1 is in.
      const others: GaugeState[] = best ? [done(20), done(30)] : [done(20), empty];
      const { unmount } = render(
        <PackAnswer kind="hook" rows={picked([state, ...others], failed ? [0] : [])} queue={null} onOpen={() => {}} />,
      );
      const li = rows()[0]!;
      if (best) expect(within(columnOf(li)).getByText("Best")).toBeInTheDocument();
      if (state.kind === "empty" && !failed) expect(columnOf(li)).toHaveTextContent(/^Pick$/);
      const boxOf = (row: HTMLElement) => [...columnOf(row).classList].filter((c) => /^(w-|min-w-|max-w-|shrink-0$|justify-)/.test(c)).sort();
      const column = boxOf(li);
      // Every row has it, the untested last one included.
      expect(boxOf(rows()[2]!)).toEqual(column);
      const text = li.querySelector<HTMLElement>('[aria-haspopup="dialog"]')!.className;
      unmount();
      return { column, text };
    });
    expect(shapes[0]!.column).toEqual(["justify-end", "shrink-0", "w-[84px]"]);
    for (const shape of shapes) expect(shape).toEqual(shapes[0]);
  });

  it("the one reflow is the moment a test starts: no column, then the fixed one on every row, which then holds", () => {
    const { rerender } = render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onOpen={() => {}} />);
    expect(document.querySelectorAll('[data-part="row-status"]')).toHaveLength(0);
    rerender(<PackAnswer kind="hook" rows={hookRows([{ kind: "running" }, { kind: "waiting" }, { kind: "waiting" }])} queue={{ done: 0, total: 3 }} onOpen={() => {}} />);
    const during = rows().map((li) => columnOf(li).className);
    expect(during.every((c) => c.includes("w-[84px]"))).toBe(true);
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onOpen={() => {}} />);
    expect(rows().map((li) => columnOf(li).className)).toEqual(during);
  });

  // Owner 2026-12-10: "Best" stacked above its number pushed it down. The tag is beside it, to its left.
  it("the leader's tag sits to the left of its number on the same line, inside the column's one width", () => {
    const { rerender } = render(
      <PackAnswer kind="hook" rows={hookRows([done(30), done(22), { kind: "running" }])} queue={{ done: 2, total: 3 }} onOpen={() => {}} />,
    );
    const before = columnOf(rows()[2]!).className;
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={() => {}} onOpen={() => {}} />);
    expect(columnOf(rows()[2]!).className).toBe(before);
    const tag = within(columnOf(rows()[2]!)).getByText("Best");
    const number = within(columnOf(rows()[2]!)).getByRole("img", { name: "45% would stop to watch" });
    expect(number.parentElement).toBe(tag.parentElement);
    expect(tag.parentElement).not.toHaveClass("flex-col");
    expect(tag.compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(number).toHaveClass("text-foreground");
    // The other rows' numbers stay in the secondary ink.
    expect(within(rows()[0]!).getByRole("img", { name: "30% would stop to watch" })).toHaveClass("text-foreground-secondary");
  });

  it("the column is the row button's sibling, never inside it; the number sits with the text, under the row's layer", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), empty, empty], [1])} queue={null} onOpen={() => {}} />);
    for (const li of rows()) {
      const open = within(li).getByRole("button", { name: /^Open: / });
      const column = columnOf(li);
      expect(open.contains(column)).toBe(false);
      expect(column.contains(open)).toBe(false);
      expect(open.contains(li.querySelector('[data-part="row-number"]'))).toBe(false);
    }
    // "Couldn't test" is drawn in the column now, not under the row's text; the button is still described by it.
    const failed = within(rows()[1]!).getByText("Couldn't test");
    const open = within(rows()[1]!).getByRole("button", { name: /^Open: / });
    expect(open.contains(failed)).toBe(false);
    expect(columnOf(rows()[1]!).contains(failed)).toBe(true);
    expect(open).toHaveAccessibleDescription("Hook 2, Couldn't test");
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

  it("a row not asked for yet is described by its number alone, the live region's noun", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} onOpen={() => {}} />);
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
    render(<PackAnswer kind="idea" rows={IDEAS_4.slice(0, 2).map((b) => ({ key: b.props.title, text: b.props.title, state: empty }))} queue={null} onOpen={() => {}} />);
    expect(screen.getAllByRole("button", { name: /^Open: / })[1]).toHaveAccessibleDescription("Idea 2");
  });

  it("the row's button is described by its number and its status, so its result is read with it (the number is not focusable)", () => {
    render(<PackAnswer kind="hook" rows={hookRows([done(30), { kind: "running" }, { kind: "waiting" }])} queue={null} onOpen={() => {}} />);
    const [first, second, third] = screen.getAllByRole("button", { name: /^Open: / });
    expect(first).toHaveAccessibleDescription("Hook 1, 30% would stop to watch");
    expect(second).toHaveAccessibleDescription("Hook 2, Testing");
    expect(third).toHaveAccessibleDescription("Hook 3, Waiting");
    // Its words are held once, hidden, outside the rows: no row's text says "Testing" twice.
    const words = document.getElementById(second!.getAttribute("aria-describedby")!.split(" ").at(-1)!)!;
    expect(words).toHaveTextContent(/^Testing$/);
    expect(words.closest("[hidden]")).not.toBeNull();
    expect(words.closest("li")).toBeNull();
    // The row itself draws no "Testing" (its bar says it; the header counts): the words are said once.
    expect(within(rows()[1]!).queryAllByText("Testing")).toHaveLength(0);
    cleanup();
    render(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onOpen={() => {}} />);
    expect(screen.getAllByRole("button", { name: /^Open: / })[2]).toHaveAccessibleDescription("Hook 3, Best: 45% would stop to watch");
    cleanup();
    render(<PackAnswer kind="idea" rows={IDEAS_4.slice(0, 1).map((b) => ({ key: b.props.title, text: b.props.title, sub: b.props.angle, state: done(40) }))} queue={null} onOpen={() => {}} />);
    expect(screen.getByRole("button", { name: /^Open: / })).toHaveAccessibleDescription(
      "Idea 1, Aesthetic routines are performative, not functional. 40% would stop to watch",
    );
  });

  it("Attila's pick is described as such: 'Hook 1, Attila's pick'", () => {
    render(<PackAnswer kind="hook" rows={picked([empty, empty, empty])} queue={null} onOpen={() => {}} />);
    const [first, second] = screen.getAllByRole("button", { name: /^Open: / });
    expect(first).toHaveAccessibleDescription("Hook 1, Attila's pick");
    expect(second).toHaveAccessibleDescription("Hook 2");
  });

  it("without onOpen: no row button", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} />);
    expect(screen.queryAllByRole("button", { name: /^Open: / })).toHaveLength(0);
  });

  it("has no axe violations with the rows as buttons", async () => {
    const { container } = render(
      <PackAnswer kind="hook" rows={picked([empty, done(22), { kind: "running" }], [0])} queue={{ done: 1, total: 2 }} onSimulateAll={() => {}} onOpen={() => {}} />,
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

  // PR A rule 2: the strip has no box of its own any more, so the first row's hairline is what separates it.
  it("the header '3 hooks' first, then the source row, then the rows (the hairline over the first): one button 'Built on @handle' with the proof line and their opening", () => {
    render(<PackAnswer kind="hook" rows={hookRows([empty, empty, empty])} queue={null} source={RUN_SOURCE} onOpen={() => {}} />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    expect(strip.closest('[data-answer="card"]')).not.toBeNull();
    const header = screen.getByText("3 hooks");
    expect(header.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const firstRow = document.querySelector('[data-row="0"]')!;
    expect(strip.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(firstRow.closest("ol")!.className).not.toContain("border-t-0");
    expect(firstRow).toHaveClass("border-t", "border-border");
    expect(strip).toHaveClass("mb-3");
    expect(strip.querySelector('[data-part="source-stats"]')).toHaveTextContent(/^14× their followers · 2\.1M views$/);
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
    const { container } = render(<PackAnswer kind="hook" rows={hookRows([empty, done(30), empty])} queue={null} source={RUN_SOURCE} onOpen={() => {}} />);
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
    expect(document.querySelector('[data-part="pack-foot"]')).toBe(place);
    rerender(<PackAnswer kind="hook" rows={hookRows(sealed)} queue={null} onScript={() => {}} />);
    expect(primary(/Script the best/).closest(".land")).toBe(place);
  });
});

// Final review F1: a press that starts a test takes its control away ("Test all" leaves with its batch). Focus
// must not fall to the page with it, and must never be taken later by a press the queue refused. Since the
// 2026-12-10 redesign there is no row pill: "Test all" is the card's one test control, and the place it hands
// focus to is the header's progress words.
describe("PackAnswer — focus when the pressed control leaves", () => {
  /** The queue as the thread holds it: "Test all" moves the rows on, unless the queue refuses. `start` moves
   *  row 1 on from outside the card (its sheet's Test). `before` runs first in every press. */
  function Queued({ refuses = false, before }: { refuses?: boolean; before?: () => void }) {
    const [states, setStates] = useState<GaugeState[]>([empty, empty, empty]);
    const [queue, setQueue] = useState<PackQueue | null>(null);
    return (
      <>
        <button type="button">Elsewhere</button>
        <button
          type="button"
          onClick={() => {
            setStates((s) => s.map((st, i) => (i === 0 ? { kind: "running" } : st)));
            setQueue({ done: 0, total: 1 });
          }}
        >
          Start hook 1 from outside
        </button>
        <PackAnswer
          kind="hook"
          rows={hookRows(states)}
          queue={queue}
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

  it("Test all: the button leaves, and focus goes to the header's 'Testing 1 of 3', a place (unringed) that says what happened", () => {
    render(<Queued />);
    const all = primary(/^Test all 3$/);
    all.focus();
    fireEvent.click(all);
    expect(all.isConnected).toBe(false);
    const progress = screen.getByRole("progressbar", { name: "Testing" });
    expect(document.activeElement).toBe(progress);
    expect(progress).toHaveTextContent(/^Testing 1 of 3$/);
    expect(progress).toHaveAttribute("tabindex", "-1");
    expect(progress.style.outline).toMatch(/^none/);
  });

  it("the header's words are one element through the batch: focus stays on it as the batch ends and they become 'would stop to watch'", () => {
    function Batch() {
      const [states, setStates] = useState<GaugeState[]>([empty, empty, empty]);
      const [queue, setQueue] = useState<PackQueue | null>(null);
      return (
        <>
          <button type="button" onClick={() => (setStates(sealed), setQueue(null))}>
            Land every result
          </button>
          <PackAnswer
            kind="hook"
            rows={hookRows(states)}
            queue={queue}
            onSimulateAll={() => (setStates([{ kind: "running" }, { kind: "waiting" }, { kind: "waiting" }]), setQueue({ done: 0, total: 3 }))}
            onScript={() => {}}
          />
        </>
      );
    }
    render(<Batch />);
    const all = primary(/^Test all 3$/);
    all.focus();
    fireEvent.click(all);
    const place = headerStatus()!;
    expect(document.activeElement).toBe(place);
    // Every result lands from outside the card (the queue; a synthetic click moves no focus): the same node
    // stays, focusable, and keeps focus.
    fireEvent.click(screen.getByRole("button", { name: "Land every result" }));
    expect(headerStatus()).toBe(place);
    expect(place).toHaveTextContent(/^would stop to watch$/);
    expect(place).toHaveAttribute("tabindex", "-1");
    expect(place).not.toHaveAttribute("role");
    expect(document.activeElement).toBe(place);
    expect(screen.getByRole("button", { name: "Script the best" })).toBeInTheDocument();
  });

  it("Test all refused: the button stays and so does focus; later, a test started elsewhere does not take it", () => {
    render(<Queued refuses />);
    const all = primary(/^Test all 3$/);
    all.focus();
    fireEvent.click(all);
    expect(all.isConnected).toBe(true);
    expect(document.activeElement).toBe(all);
    all.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole("button", { name: "Start hook 1 from outside" }));
    expect(screen.queryByRole("button", { name: /^Test all/ })).toBeNull();
    expect(document.activeElement).not.toBe(screen.getByRole("progressbar", { name: "Testing" }));
  });

  it("focus already moved elsewhere before the button left: it is not taken back", () => {
    render(<Queued before={() => screen.getByRole("button", { name: "Elsewhere" }).focus()} />);
    const all = primary(/^Test all 3$/);
    all.focus();
    fireEvent.click(all);
    expect(all.isConnected).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  });
});
