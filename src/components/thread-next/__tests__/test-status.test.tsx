/** @vitest-environment happy-dom */
/**
 * TestStatus — a text's test in one slot (spec 2026-12-07 §2.1, §2.4): the pill, Waiting, Testing over
 * its bar, the number, Couldn't test. Rendered for real; nothing stood in for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { TestStatus } from "../test-status";

afterEach(cleanup);

const TEXT = "I spent $40 on meal prep and it tasted like regret. Here is the $5 version that actually keeps me alive during finals.";

describe("TestStatus on a pack row", () => {
  it("not tested: a pill that says Test, named after its text (cut to 60), and fires the test", () => {
    const onTest = vi.fn();
    render(<TestStatus state={{ kind: "empty" }} failed={false} text={TEXT} label="Test" onTest={onTest} />);
    const pill = screen.getByRole("button", { name: /^Test: I spent \$40 on meal prep/ });
    expect(pill).toHaveTextContent(/^Test$/);
    expect(pill.getAttribute("aria-label")!.length).toBeLessThanOrEqual("Test: ".length + 60);
    expect(pill).toHaveAttribute("data-gauge", "empty");
    expect(pill).toHaveClass("pointer-events-auto");
    fireEvent.click(pill);
    expect(onTest).toHaveBeenCalledTimes(1);
  });

  it("no queue: the pill is drawn disabled", () => {
    render(<TestStatus state={{ kind: "empty" }} failed={false} text={TEXT} label="Test" />);
    expect(screen.getByRole("button", { name: /^Test: / })).toBeDisabled();
  });

  it("waiting: 'Waiting', no control", () => {
    const { container } = render(<TestStatus state={{ kind: "waiting" }} failed={false} text={TEXT} label="Test" />);
    expect(container.querySelector('[data-gauge="waiting"]')).toHaveTextContent(/^Waiting$/);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("running: 'Testing' over a thin bar that implies no number; no control", () => {
    const { container } = render(<TestStatus state={{ kind: "running" }} failed={false} text={TEXT} label="Test" />);
    const running = container.querySelector('[data-gauge="running"]')!;
    expect(running).toHaveTextContent(/^Testing$/);
    const bar = running.querySelector('[data-part="test-bar"]')!;
    expect(bar).toHaveAttribute("aria-hidden");
    expect(bar.firstElementChild).toHaveClass("motion-safe:animate-[test-bar_1.2s_ease-in-out_infinite]");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("with reduced motion the bar is its track alone: no still segment that reads as a share done", () => {
    const { container } = render(<TestStatus state={{ kind: "running" }} failed={false} text={TEXT} label="Test" />);
    const segment = container.querySelector('[data-part="test-bar"]')!.firstElementChild!;
    expect(segment).toHaveClass("motion-reduce:hidden");
  });

  it("done: the number as a chip, named '45% would stop to watch', never a link; the leader's tag beside it", () => {
    const { container } = render(<TestStatus state={{ kind: "done", value: 44.6 }} failed={false} text={TEXT} label="Test" tag="Best" />);
    const chip = screen.getByRole("img", { name: "45% would stop to watch" });
    expect(chip).toHaveTextContent(/^45%$/);
    expect(chip).toHaveAttribute("data-gauge", "done");
    expect(chip).toHaveAttribute("data-value", "45");
    expect(container.querySelector('[data-part="lead-tag"]')).toHaveTextContent("Best");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("failed (empty again): the pill again; the row says Couldn't test under its own text", () => {
    render(<TestStatus state={{ kind: "empty" }} failed text={TEXT} label="Test" onTest={() => {}} />);
    expect(screen.getByRole("button", { name: /^Test: / })).toBeEnabled();
    expect(screen.queryByText("Couldn't test")).toBeNull();
  });

  it("every part but the pill lets a tap through to the row under it", () => {
    for (const state of [{ kind: "waiting" }, { kind: "running" }, { kind: "done", value: 30 }] as const) {
      const { container, unmount } = render(<TestStatus state={state} failed={false} text={TEXT} label="Test" />);
      expect(container.firstElementChild).toHaveClass("pointer-events-none");
      unmount();
    }
  });
});

describe("TestStatus in a slot (the script's opening)", () => {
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
      <TestStatus state={{ kind: "empty" }} failed={false} text="A" label="Test" onTest={() => {}} />
      <TestStatus state={{ kind: "waiting" }} failed={false} text="B" label="Test" />
      <TestStatus state={{ kind: "running" }} failed={false} text="C" label="Test" />
      <TestStatus state={{ kind: "done", value: 30 }} failed={false} text="D" label="Test" tag="Best" />
      <TestStatus variant="slot" state={{ kind: "empty" }} failed text="E" label="Test the opening" onTest={() => {}} />
      <TestStatus variant="slot" state={{ kind: "done", value: 41 }} failed={false} text="F" label="Test the opening" href="/x" />
    </div>,
  );
  // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
  expect(await axe(container)).toHaveNoViolations();
});
