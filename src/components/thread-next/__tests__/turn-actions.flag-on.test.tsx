/** @vitest-environment happy-dom */
/**
 * The action row under a turn and its versions (spec 2026-12-07-chat-regenerate-edit §6.3, §6.5), through the
 * real `ThreadTurn` export. The composer's ops are a spy provider (the composer is Task 9's).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";
import { TurnOpsContext, type TurnOps } from "@/lib/thread-next/turn-ops-context";
import { TurnActions } from "@/components/thread-next/turn-actions";
import type { RehydrateTurn } from "@/components/app/home/rehydrate-thread";
import { ACCOUNT_READ_FULL, MEAL_PREP_HOOKS } from "./fixtures/answers";

afterEach(cleanup);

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
function draw(props: Partial<ThreadTurnProps> & { blocks: unknown[] }, ops: TurnOps | null) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TurnOpsContext.Provider value={ops}>
        <ThreadTurn showFollowups={false} {...props} />
      </TurnOpsContext.Provider>
    </QueryClientProvider>,
  );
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

  it("an older version shown offers no Retry the rest, even when it was cut off", () => {
    const cut = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
    const cutV1: RehydrateTurn = { userTurn: "best time to post?", userMessageId: "q1", blocks: [md("Even"), { type: "turn-status", props: { status: "cut-off", turnId: cut } }] };
    draw({ ...cutV1, versions: [cutV1, versions[1]!], versionIndex: 0, offerOps: true, offerResume: true }, spyOps());
    expect(screen.getByText("The answer was cut off.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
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
