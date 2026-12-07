/** @vitest-environment happy-dom */
/**
 * The action row under a turn and its versions (spec 2026-12-07-chat-regenerate-edit §6.3, §6.5), through the
 * real `ThreadTurn` export. The composer's ops are a spy provider (the composer is Task 9's).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";
import { TurnOpsContext, type TurnOps } from "@/lib/thread-next/turn-ops-context";
import { TurnActions } from "@/components/thread-next/turn-actions";
import type { RehydrateTurn } from "@/components/app/home/rehydrate-thread";
import { FollowupContext, type FollowupHandler } from "@/lib/followup-context";
import { resetLanding } from "@/lib/thread-next/landing";
import { ACCOUNT_READ_FULL, MEAL_PREP_HOOKS, runHeader } from "./fixtures/answers";

// The network is a stand-in that never answers (as `thread-turn-next.flag-on.test.tsx`): a card's reads stay
// pending, so nothing reaches a real host and the run's output stays clean.
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  // The landing's memory is the page's: one case's landing must not carry into the next.
  resetLanding();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const md = (text: string) => ({ type: "markdown", props: { text } });
const v = (id: string, ask: string, answer: string): RehydrateTurn => ({
  userTurn: ask,
  userMessageId: id,
  blocks: [md(answer)],
  blockOrigins: [{ messageId: `${id}-a`, index: 0 }],
});
function spyOps(busy = false): TurnOps {
  return { tryAgain: vi.fn(), edit: vi.fn(), choose: vi.fn(), busy };
}
function tree(props: Partial<ThreadTurnProps> & { blocks: unknown[] }, ops: TurnOps | null, followup?: FollowupHandler) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <FollowupContext.Provider value={followup}>
        <TurnOpsContext.Provider value={ops}>
          <ThreadTurn showFollowups={false} {...props} />
        </TurnOpsContext.Provider>
      </FollowupContext.Provider>
    </QueryClientProvider>
  );
}
function draw(props: Partial<ThreadTurnProps> & { blocks: unknown[] }, ops: TurnOps | null, followup?: FollowupHandler) {
  return render(tree(props, ops, followup));
}
const row = () => document.querySelector('[data-part="turn-actions"]') as HTMLElement | null;

describe("the action row", () => {
  it("under the last turn's answer: Copy and Try again; Try again re-runs it with its own ask", () => {
    const ops = spyOps();
    draw({ ...v("q1", "best time to post?", "Evenings."), offerOps: true }, ops);
    const actions = within(row()!);
    expect(actions.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    fireEvent.click(actions.getByRole("button", { name: "Try again" }));
    expect(ops.tryAgain).toHaveBeenCalledWith({ userMessageId: "q1", ask: "best time to post?", skill: undefined, versionCount: 2 });
  });

  it("a hooks turn's Try again pins hooks", () => {
    const ops = spyOps();
    draw(
      { userTurn: "hooks for meal prep", userMessageId: "q1", blocks: [{ type: "run-header", props: { skill: "hooks" } }, ...MEAL_PREP_HOOKS, md("Five hooks.")], offerOps: true },
      ops,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(ops.tryAgain).toHaveBeenCalledWith(expect.objectContaining({ skill: "hooks" }));
  });

  it("no Try again on an earlier turn, on another door's answer, on a video's turn, or outside the composer", () => {
    const ops = spyOps();
    draw({ ...v("q1", "best time?", "Evenings."), offerOps: false }, ops);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    cleanup();
    draw({ userTurn: "read my account", userMessageId: "q1", blocks: [ACCOUNT_READ_FULL], offerOps: true }, ops);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    cleanup();
    draw({ userTurn: "take 3.mp4", userMessageId: "q1", blocks: [md("x")], offerOps: true }, ops);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    cleanup();
    draw({ ...v("q1", "best time?", "Evenings."), offerOps: true }, null);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("nothing while the answer streams", () => {
    draw({ userTurn: "best time?", blocks: [md("Even")], live: { skill: "chat", isStreaming: true, stages: [] } as ThreadTurnProps["live"], offerOps: true }, spyOps());
    expect(row()).toBeNull();
  });
});

describe("the versions", () => {
  const versions = [v("q1", "best time to post?", "Evenings."), v("q2", "best time to post?", "Mornings.")];

  it("on the last turn a flip is the choice: the composer is told, nothing is browsed here", () => {
    const ops = spyOps();
    draw({ ...versions[1]!, versions, versionIndex: 1, offerOps: true }, ops);
    expect(within(row()!).getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next version" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(ops.choose).toHaveBeenCalledWith("q1");
    expect(screen.getByText("Mornings.")).toBeInTheDocument();
  });

  it("on an earlier turn the arrows browse it here, and the composer is not told", () => {
    const ops = spyOps();
    draw({ ...versions[1]!, versions, versionIndex: 1, offerOps: false }, ops);
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(screen.getByText("Evenings.")).toBeInTheDocument();
    expect(screen.queryByText("Mornings.")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(ops.choose).not.toHaveBeenCalled();
  });

  // Retry the rest needs the thread's follow-up handler (`TurnStatusLine`): given here, so the gate under test
  // is the version's place alone.
  const cut = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
  const cutVersion = (id: string): RehydrateTurn => ({
    userTurn: "best time to post?",
    userMessageId: id,
    blocks: [md("Even"), { type: "turn-status", props: { status: "cut-off", turnId: cut } }],
  });

  it("an older version shown offers no Retry the rest, even when it was cut off", () => {
    const cutV1 = cutVersion("q1");
    draw({ ...cutV1, versions: [cutV1, versions[1]!], versionIndex: 0, offerOps: true, offerResume: true }, spyOps(), vi.fn());
    expect(screen.getByText("The answer was cut off.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("the same cut-off version shown as the newest offers Retry the rest", () => {
    const followup = vi.fn();
    const cutV2 = cutVersion("q2");
    draw({ ...cutV2, versions: [versions[0]!, cutV2], versionIndex: 1, offerOps: true, offerResume: true }, spyOps(), followup);
    expect(screen.getByText("The answer was cut off.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry the rest" }));
    expect(followup).toHaveBeenCalledWith("best time to post?", undefined, { resumeOf: cut });
  });

  // §5.1 step 4: only the newest version, the thread's last row, is answered in place when it has no answer.
  it("Try again on an answerless version: in place when it is the newest, a new version when it is not", () => {
    const empty = (id: string): RehydrateTurn => ({ userTurn: "best time to post?", userMessageId: id, blocks: [] });
    const ops = spyOps();
    const newest = [versions[0]!, empty("q2")];
    draw({ ...newest[1]!, versions: newest, versionIndex: 1, offerOps: true }, ops);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(ops.tryAgain).toHaveBeenLastCalledWith(expect.objectContaining({ userMessageId: "q2", versionCount: 2 }));
    cleanup();
    const older = [empty("q1"), versions[1]!];
    draw({ ...older[0]!, versions: older, versionIndex: 0, offerOps: true }, ops);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(ops.tryAgain).toHaveBeenLastCalledWith(expect.objectContaining({ userMessageId: "q1", versionCount: 3 }));
  });

  it("disabled while a run is live", () => {
    draw({ ...versions[1]!, versions, versionIndex: 1, offerOps: false }, spyOps(true));
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
  });

  it("a live replacement shows its own count, both arrows disabled", () => {
    draw({ userTurn: "best time to post?", blocks: [md("Noon")], live: { skill: "chat", isStreaming: true, stages: [], versionCount: 3 } as ThreadTurnProps["live"] }, spyOps(true));
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next version" })).toBeDisabled();
  });

  // Thread feel §4.3: a live Try again's arrows are drawn from its send, so the row must not open the turn's
  // landing group while it waits (the group keeps the first landing it is given): its cards still land.
  it.each([undefined, 2])("a live hooks run's cards land after its wait (versionCount %s)", (versionCount) => {
    const waiting = { skill: "hooks" as const, isStreaming: true, stages: [{ name: "Generating", status: "active" as const }], versionCount };
    const landed = { ...waiting, stages: [{ name: "Generating", status: "done" as const }] };
    const ask = "hooks for meal prep";
    const { container, rerender } = draw({ userTurn: ask, blocks: [runHeader("hooks")], live: waiting as ThreadTurnProps["live"] }, spyOps(true));
    expect(container.querySelector("[data-thread-landing]")).toBeNull();
    if (versionCount) expect(within(row()!).getByText("2 / 2")).toBeInTheDocument();
    rerender(tree({ userTurn: ask, blocks: [runHeader("hooks"), ...MEAL_PREP_HOOKS], live: landed as ThreadTurnProps["live"] }, spyOps(true)));
    const group = container.querySelector("[data-thread-landing]") as HTMLElement | null;
    expect(group).not.toBeNull();
    expect(group!.style.getPropertyValue("--landed")).toBe("0ms");
    if (versionCount) expect(group!.contains(row())).toBe(true);
  });

  // A flip remounts the turn (keyed by its version): the arrow pressed keeps the focus, or the other one when
  // the pressed one is now at its end.
  describe("focus across a flip", () => {
    const three = [v("q1", "best time to post?", "Evenings."), v("q2", "best time to post?", "Mornings."), v("q3", "best time to post?", "Noon.")];
    const arrow = (name: "Previous version" | "Next version") => screen.getByRole("button", { name });

    it("browsing an earlier turn: the pressed arrow, then the other at the end", () => {
      draw({ ...three[2]!, versions: three, versionIndex: 2, offerOps: false }, spyOps());
      arrow("Previous version").focus();
      fireEvent.click(arrow("Previous version"));
      expect(screen.getByText("2 / 3")).toBeInTheDocument();
      expect(document.activeElement).toBe(arrow("Previous version"));
      fireEvent.click(arrow("Previous version"));
      expect(screen.getByText("1 / 3")).toBeInTheDocument();
      expect(document.activeElement).toBe(arrow("Next version"));
    });

    it("choosing on the last turn: the composer's swap lands focus on the arrow", () => {
      const ops = spyOps();
      const two = three.slice(0, 2);
      const { rerender } = draw({ ...two[1]!, versions: two, versionIndex: 1, offerOps: true }, ops);
      arrow("Previous version").focus();
      fireEvent.click(arrow("Previous version"));
      expect(ops.choose).toHaveBeenCalledWith("q1");
      // The composer shows the choice: the same turn, its other version current.
      rerender(tree({ ...two[0]!, versions: two, versionIndex: 0, offerOps: true }, ops));
      expect(screen.getByText("Evenings.")).toBeInTheDocument();
      expect(document.activeElement).toBe(arrow("Next version"));
    });

    it("a remount no flip asked for takes no focus", () => {
      const ops = spyOps();
      const two = three.slice(0, 2);
      const { rerender } = draw({ ...two[1]!, versions: two, versionIndex: 1, offerOps: true }, ops);
      // A fold puts a third version in (a new key, so a new body): nothing was pressed.
      rerender(tree({ ...three[2]!, versions: three, versionIndex: 2, offerOps: true }, ops));
      expect(screen.getByText("Noon.")).toBeInTheDocument();
      expect(document.activeElement).toBe(document.body);
    });
  });

  it("a browsed version is the turn's own: another turn's group drawn in its place starts at its current version", () => {
    const { rerender } = draw({ ...versions[1]!, versions, versionIndex: 1, offerOps: false }, spyOps());
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(screen.getByText("Evenings.")).toBeInTheDocument();
    const other = [v("r1", "hooks?", "Old."), v("r2", "hooks?", "New.")];
    rerender(tree({ ...other[1]!, versions: other, versionIndex: 1, offerOps: false }, spyOps()));
    expect(screen.getByText("New.")).toBeInTheDocument();
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
  });
});

// Moved from `streamed-text.test.tsx` (Copy left `StreamedAnswer` for the turn's row, §6.3), same expectations.
describe("TurnActions Copy", () => {
  const TEXT = "Hook two is **ahead** because it names the cost.";

  it("Copy sits under the ended answer, not inside its text", () => {
    draw({ ...v("q1", "best time to post?", TEXT), offerOps: false }, null);
    const wrapper = document.querySelector(".md")!.parentElement!;
    const copy = screen.getByRole("button", { name: "Copy" });
    expect(wrapper.contains(copy)).toBe(false);
    expect(wrapper.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // Rulings 17: the turn's Copy copies the whole turn's text, not one part of it.
  it("Copy takes the text it is given (the turn's whole text), then a check and 'Copied' for a moment", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const WHOLE = `First part.\n\n${TEXT}`;
    try {
      render(<TurnActions copyText={WHOLE} />);
      expect(document.querySelector('[data-part="copied-mark"]')).toBeNull();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      });
      expect(writeText).toHaveBeenCalledWith(WHOLE);
      expect(screen.getByRole("status")).toHaveTextContent("Copied");
      expect(document.querySelector('[data-part="copied-mark"]')).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    }
  });

  it("not given a text to copy: no Copy, and a row with nothing in it is not drawn", () => {
    const { container } = render(<TurnActions />);
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
    expect(container.firstElementChild).toBeNull();
    const nulled = render(<TurnActions copyText={null} />);
    expect(within(nulled.container).queryByRole("button", { name: "Copy" })).toBeNull();
    expect(nulled.container.firstElementChild).toBeNull();
  });

  it("one quiet Copy in the muted ink, a 34 target pulled 8 to the left and 4 up into the chips' rhythm", () => {
    const { container } = render(<TurnActions copyText="An answer." />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    const copy = screen.getByRole("button", { name: "Copy" });
    expect(copy).toHaveClass("h-[34px]", "w-[34px]", "text-foreground-muted");
    expect(copy).not.toHaveClass("text-foreground-secondary");
    expect(container.firstElementChild).toHaveClass("-ml-2", "-mt-1");
    expect(screen.queryByText(/Try again/)).toBeNull();
  });
});
