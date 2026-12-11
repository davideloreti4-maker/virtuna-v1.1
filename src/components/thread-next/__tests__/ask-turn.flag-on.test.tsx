/** @vitest-environment happy-dom */

/**
 * The ask-back panel (Part 2) reached the way the thread reaches it: the real `PersistedThreadStream` (which
 * provides the thread's answers) drawing turns through the real `ThreadTurn` export, whose constant fork picks
 * `ThreadTurnNext` in the flag-on build. The send is the one stand-in (the composer's `sendChatFollowup` is the
 * network boundary). Fixture text is invented.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { PersistedThreadStream } from "@/components/thread/persisted-thread-stream";
import { FollowupContext, type FollowupHandler } from "@/lib/followup-context";
import type { AskUserBlock } from "@/lib/tools/blocks";
import { md } from "./fixtures/answers";

afterEach(cleanup);

const ASK_ID = "8e3f6c3b-bd80-4f4b-8c5d-4a5b6c7d8e9f";
const ASK: AskUserBlock = {
  type: "ask-user",
  props: {
    askId: ASK_ID,
    origin: "model",
    toolCallId: "call_1",
    questions: [
      {
        question: "Which platform will you post it on?",
        header: "Platform",
        options: [
          { label: "TikTok", description: "Fast cuts, sound on." },
          { label: "Instagram", description: "Reels." },
        ],
        multi: false,
      },
    ],
  },
};
// Stored as the route stores it: the panel's row, then the words.
const panelTurn = { userTurn: "What should my first video be?", blocks: [ASK, md("One thing first.", "chat-agent")] };
const PICKS = [{ q: 0, options: [1] }];

type Props = Parameters<typeof PersistedThreadStream>[0];
function draw(props: Props, sendImpl?: FollowupHandler) {
  const send = vi.fn<FollowupHandler>(sendImpl);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (p: Props) => (
    <QueryClientProvider client={qc}>
      <FollowupContext.Provider value={send}>
        <PersistedThreadStream {...p} />
      </FollowupContext.Provider>
    </QueryClientProvider>
  );
  const view = render(tree(props));
  return { send, redraw: (p: Props) => view.rerender(tree(p)) };
}

const panel = () => document.querySelector<HTMLElement>('[data-part="ask-panel"]');
const chips = () => document.querySelector('[data-testid="followup-row"]');

describe("the ask-back panel in a thread", () => {
  it("the thread's last turn: open, after the words, no next-step chips under it; Submit sends the answer", () => {
    const { send } = draw({ persistedTurns: [panelTurn] });
    expect(panel()?.dataset.state).toBe("open");
    const words = screen.getByText("One thing first.");
    expect(words.compareDocumentPosition(panel()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chips()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(send).toHaveBeenCalledWith("Instagram", undefined, { answer: { askId: ASK_ID, picks: PICKS } });
  });

  it("stays answered while the answer runs and once it is stored (the thread's own record, not the panel's)", () => {
    const { redraw } = draw({ persistedTurns: [panelTurn] });
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    // The sent question is the live turn: a question after the panel, carrying no answer of its own.
    redraw({ persistedTurns: [panelTurn], liveTurn: { userTurn: "Instagram", blocks: [], live: { skill: "chat", isStreaming: true } } });
    expect(panel()?.dataset.state).toBe("answered");
    expect(panel()?.textContent).toBe("Platform: Instagram");
    // Folded into history: the stored question row carries the answer.
    redraw({ persistedTurns: [panelTurn, { userTurn: "Instagram", answer: { askId: ASK_ID, picks: PICKS }, blocks: [md("Open on the pour.")] }] });
    expect(panel()?.dataset.state).toBe("answered");
    expect(chips()).toBeTruthy();
  });

  it("answered from the live turn: still answered when the turn folds into history and its panel is drawn anew", () => {
    const live = { userTurn: "What should my first video be?", blocks: [md("One thing first."), ASK], live: { skill: "chat" as const, isStreaming: false } };
    const { send, redraw } = draw({ persistedTurns: [], liveTurn: live });
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(send).toHaveBeenCalledTimes(1);
    // The fold: the same turn, now a persisted one (another element), nothing after it yet (the send is held).
    redraw({ persistedTurns: [panelTurn] });
    expect(panel()?.dataset.state).toBe("answered");
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    // The held send goes: its question is the live turn.
    redraw({ persistedTurns: [panelTurn], liveTurn: { userTurn: "Instagram", blocks: [], live: { skill: "chat", isStreaming: true } } });
    expect(panel()?.textContent).toBe("Platform: Instagram");
  });

  it("a send the meter refuses (held through the fold) leaves the panel answerable again", async () => {
    let refuse!: () => void;
    const outcome = new Promise<"refused">((resolve) => (refuse = () => resolve("refused")));
    const live = { userTurn: "What should my first video be?", blocks: [md("One thing first."), ASK], live: { skill: "chat" as const, isStreaming: false } };
    const { redraw } = draw({ persistedTurns: [], liveTurn: live }, () => outcome);
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    // The fold: the panel drawn anew in history, answered from the thread's record.
    redraw({ persistedTurns: [panelTurn] });
    expect(panel()?.dataset.state).toBe("answered");
    await act(async () => refuse());
    expect(panel()?.dataset.state).toBe("open");
    expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy();
  });

  it("answered in a reloaded thread: one quiet line, the chips under the last answer", () => {
    draw({
      persistedTurns: [panelTurn, { userTurn: "Instagram", answer: { askId: ASK_ID, picks: PICKS }, blocks: [md("Open on the pour.")] }],
    });
    expect(panel()?.dataset.state).toBe("answered");
    expect(panel()?.textContent).toBe("Platform: Instagram");
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    expect(chips()).toBeTruthy();
  });

  it("a typed question came instead: Not answered", () => {
    draw({ persistedTurns: [panelTurn, { userTurn: "never mind, write me a script", blocks: [md("Sure.")] }] });
    expect(panel()?.dataset.state).toBe("unanswered");
    expect(panel()?.textContent).toContain("Not answered");
  });

  it("a live turn's panel is open once its stream has ended, before the reload", () => {
    draw({
      persistedTurns: [],
      liveTurn: { userTurn: "What should my first video be?", blocks: [md("One thing first."), ASK], live: { skill: "chat", isStreaming: false } },
    });
    expect(panel()?.dataset.state).toBe("open");
    expect(chips()).toBeNull();
  });
});
