/** @vitest-environment happy-dom */
/**
 * A text's test in one place (spec 2026-12-07 §2.1, §2.4): `TestStatus`, the slot under a script's opening
 * and a remix's hook (the pill, Waiting, Testing over its bar, the number, Couldn't test), and `RowStatus`, a
 * pack row's trailing column since the 2026-12-10 redesign (no control; owner 2026-12-10 took the per-row
 * Test pill away). Rendered for real; nothing stood in for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ROW_STATUS_WIDTH, RowStatus, TestStatus } from "../test-status";

afterEach(cleanup);

const TEXT = "I spent $40 on meal prep and it tasted like regret. Here is the $5 version that actually keeps me alive during finals.";

describe("RowStatus, a pack row's trailing column (owner 2026-12-10)", () => {
  it("not tested: nothing at all, and never a control (the row's own test is in its sheet)", () => {
    const { container } = render(<RowStatus state={{ kind: "empty" }} failed={false} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("Attila's pick, not tested: the words 'Pick' in the secondary ink, no control", () => {
    const { container } = render(<RowStatus state={{ kind: "empty" }} failed={false} pick />);
    const tag = container.querySelector('[data-part="pick-tag"]')!;
    expect(tag).toHaveTextContent(/^Pick$/);
    expect(tag).toHaveClass("text-label", "text-foreground-secondary", "whitespace-nowrap");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("waiting: nothing drawn (the row's words keep their ink; the header counts the queue)", () => {
    const { container } = render(<RowStatus state={{ kind: "waiting" }} failed={false} pick />);
    const waiting = container.querySelector('[data-gauge="waiting"]')!;
    expect(waiting).toBeEmptyDOMElement();
    expect(container.textContent).toBe("");
  });

  it("running: the thin bar alone, which implies no number; no words, no control", () => {
    const { container } = render(<RowStatus state={{ kind: "running" }} failed={false} />);
    const running = container.querySelector('[data-gauge="running"]')!;
    expect(running.textContent).toBe("");
    const bar = running.querySelector('[data-part="test-bar"]')!;
    expect(bar).toHaveAttribute("aria-hidden");
    expect(bar.firstElementChild).toHaveClass("motion-safe:animate-[test-bar_1.2s_ease-in-out_infinite]", "motion-reduce:hidden");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("done: the number as plain text (no chip), tabular, in the secondary ink, named '45% would stop to watch'; never a link", () => {
    render(<RowStatus state={{ kind: "done", value: 44.6 }} failed={false} />);
    const number = screen.getByRole("img", { name: "45% would stop to watch" });
    expect(number).toHaveTextContent(/^45%$/);
    expect(number).toHaveAttribute("data-gauge", "done");
    expect(number).toHaveAttribute("data-value", "45");
    expect(number).toHaveClass("tabular-nums", "text-ui", "text-foreground-secondary");
    expect(number.className).not.toMatch(/\b(bg-|rounded-|px-)/);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("the leader: its number in the ink, the tag to its LEFT on the same line, never stacked over it", () => {
    const { container } = render(<RowStatus state={{ kind: "done", value: 45 }} failed={false} tag="Best" />);
    const tag = container.querySelector<HTMLElement>('[data-part="lead-tag"]')!;
    const number = screen.getByRole("img", { name: "45% would stop to watch" });
    expect(tag).toHaveTextContent(/^Best$/);
    expect(number).toHaveClass("text-foreground");
    expect(number).not.toHaveClass("text-foreground-secondary");
    const line = tag.parentElement!;
    expect(number.parentElement).toBe(line);
    expect(line).toHaveClass("flex", "items-baseline");
    expect(line).not.toHaveClass("flex-col");
    expect(tag.compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("failed (empty again): 'Couldn't test' with the id the row's button is described by; no control (the retry is the foot's and the sheet's)", () => {
    const { container } = render(<RowStatus state={{ kind: "empty" }} failed failedId="row-2-failed" pick />);
    const failed = container.querySelector('[data-part="row-failed"]')!;
    expect(failed).toHaveTextContent(/^Couldn't test$/);
    expect(failed).toHaveAttribute("id", "row-2-failed");
    expect(failed).toHaveClass("whitespace-nowrap", "text-foreground-secondary");
    // A failure outranks the pick: one thing in the column.
    expect(container.querySelector('[data-part="pick-tag"]')).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("the column's one width: sized for its widest words (measured, see ROW_STATUS_WIDTH)", () => {
    expect(ROW_STATUS_WIDTH).toBe("w-[84px]");
  });
});

describe("TestStatus in a slot (the script's opening)", () => {
  it("waiting: 'Waiting', no control; running: 'Testing' over the thin bar, no control; both let a tap through", () => {
    const { container, rerender } = render(<TestStatus variant="slot" state={{ kind: "waiting" }} failed={false} text={TEXT} label="Test the opening" />);
    expect(container.querySelector('[data-gauge="waiting"]')).toHaveTextContent(/^Waiting$/);
    expect(container.firstElementChild).toHaveClass("pointer-events-none", "h-10");
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<TestStatus variant="slot" state={{ kind: "running" }} failed={false} text={TEXT} label="Test the opening" />);
    const running = container.querySelector('[data-gauge="running"]')!;
    expect(running).toHaveTextContent(/^Testing$/);
    expect(running.querySelector('[data-part="test-bar"]')).not.toBeNull();
    expect(running).toHaveClass("pointer-events-none", "h-10");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("no queue: the pill is drawn disabled", () => {
    render(<TestStatus variant="slot" state={{ kind: "empty" }} failed={false} text={TEXT} label="Test the opening" />);
    expect(screen.getByRole("button", { name: /^Test the opening: / })).toBeDisabled();
  });

  it("the pill's name is its text cut to 60, and it fires the test", () => {
    const onTest = vi.fn();
    render(<TestStatus variant="slot" state={{ kind: "empty" }} failed={false} text={TEXT} label="Test the opening" onTest={onTest} />);
    const pill = screen.getByRole("button", { name: /^Test the opening: I spent \$40 on meal prep/ });
    expect(pill.getAttribute("aria-label")!.length).toBeLessThanOrEqual("Test the opening: ".length + 60);
    expect(pill).toHaveAttribute("data-gauge", "empty");
    fireEvent.click(pill);
    expect(onTest).toHaveBeenCalledTimes(1);
  });

  it("not tested: 'Test the opening', named 'Test the opening: <text>'", () => {
    render(<TestStatus variant="slot" state={{ kind: "empty" }} failed={false} text="I fed 10 million viral videos into an AI." label="Test the opening" onTest={() => {}} />);
    const pill = screen.getByRole("button", { name: "Test the opening: I fed 10 million viral videos into an AI." });
    expect(pill).toHaveTextContent(/^Test the opening$/);
    expect(pill).not.toHaveAccessibleDescription();
  });

  it("failed: 'Couldn't test' before the pill, which it describes", () => {
    render(<TestStatus variant="slot" state={{ kind: "empty" }} failed text="An opening" label="Test the opening" onTest={() => {}} />);
    const pill = screen.getByRole("button", { name: "Test the opening: An opening" });
    expect(pill).toHaveAccessibleDescription("Couldn't test");
    expect(screen.getByText("Couldn't test").compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("done with its page: ONE link whose name starts with its visible words (WCAG 2.5.3), then the text it opens", () => {
    render(<TestStatus variant="slot" state={{ kind: "done", value: 41 }} failed={false} text="An opening" label="Test the opening" href="/simulation/hook/t/k?as=opening" />);
    const link = screen.getByRole("link", { name: "41% would stop to watch: open the result for An opening" });
    expect(link).toHaveAttribute("href", "/simulation/hook/t/k?as=opening");
    expect(link).not.toHaveAccessibleDescription();
    // Exactly the visible words, in order, and nothing else (no sr-only copy): a reorder or an extra
    // hidden line fails here.
    expect(link.textContent).toBe("41%would stop to watch");
    // Label in name: what a voice-control user sees and says is the name's start.
    expect(link.getAttribute("aria-label")!.startsWith("41% would stop to watch")).toBe(true);
  });

  it("done without its page: the words, shown but hidden from the tree (the chip's name says them), no link (never a dead one)", () => {
    render(<TestStatus variant="slot" state={{ kind: "done", value: 41 }} failed={false} text="An opening" label="Test the opening" />);
    expect(screen.getByRole("img", { name: "41% would stop to watch" })).toBeInTheDocument();
    const caption = screen.getByText("would stop to watch");
    expect(caption).toHaveAttribute("aria-hidden", "true");
    expect(caption).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

it("has no axe violations in any state", async () => {
  const { container } = render(
    <div>
      <RowStatus state={{ kind: "empty" }} failed={false} pick />
      <RowStatus state={{ kind: "waiting" }} failed={false} />
      <RowStatus state={{ kind: "running" }} failed={false} />
      <RowStatus state={{ kind: "done", value: 30 }} failed={false} tag="Best" />
      <RowStatus state={{ kind: "empty" }} failed failedId="f" />
      <TestStatus variant="slot" state={{ kind: "empty" }} failed={false} text="A" label="Test the opening" onTest={() => {}} />
      <TestStatus variant="slot" state={{ kind: "waiting" }} failed={false} text="B" label="Test the opening" />
      <TestStatus variant="slot" state={{ kind: "running" }} failed={false} text="C" label="Test the opening" />
      <TestStatus variant="slot" state={{ kind: "empty" }} failed text="E" label="Test the opening" onTest={() => {}} />
      <TestStatus variant="slot" state={{ kind: "done", value: 41 }} failed={false} text="F" label="Test the opening" href="/x" />
    </div>,
  );
  // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
  expect(await axe(container)).toHaveNoViolations();
});
