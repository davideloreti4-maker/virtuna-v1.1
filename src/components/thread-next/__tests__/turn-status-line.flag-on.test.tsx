/** @vitest-environment happy-dom */

/**
 * How a chat turn ended, when it did not simply finish (spec 2026-12-07-chat-turn-durability §4.5,
 * §4.6): a quiet "Stopped" line, or "The answer was cut off." with "Retry the rest", which sends the
 * turn's ask again naming the cut-off turn (`resumeOf`).
 *
 * The line on its own, then reached the way the thread reaches it: through the real `ThreadTurn`
 * export, whose constant fork picks `ThreadTurnNext` in the flag-on build. A saved turn draws its
 * `turn-status` block; a live run that the route cut off draws the same line, with its own Retry.
 * Either offers Retry the rest only as the thread's last turn with no run in flight (`offerResume`,
 * owner 2026-12-07). No stand-ins: nothing here touches the network.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { FollowupContext, type FollowupHandler } from "@/lib/followup-context";
import { CUT_OFF_LINE } from "@/lib/net/run-failure";
import { PersistedThreadStream } from "@/components/thread/persisted-thread-stream";
import { forgetResumesSent, noteResumeSent } from "@/lib/thread-next/resumes-sent";
import { TurnStatusLine } from "@/components/thread-next/turn-status-line";
import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";

const A = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const B = "7d1f2e3a-1111-4222-8333-944455566677";

afterEach(() => {
  cleanup();
  forgetResumesSent();
});

describe("TurnStatusLine", () => {
  it("says Stopped, with no button", () => {
    render(<TurnStatusLine status="stopped" turnId={A} resumable={false} ask="x" />);
    expect(screen.getByText("Stopped")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers Retry the rest on a resumable cut-off turn, and sends the ask with resumeOf", () => {
    const send = vi.fn();
    render(
      <FollowupContext.Provider value={send}>
        <TurnStatusLine status="cut-off" turnId={A} resumable ask="hooks for meal prep" />
      </FollowupContext.Provider>,
    );
    expect(screen.getByText("The answer was cut off.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry the rest" }));
    expect(send).toHaveBeenCalledWith("hooks for meal prep", undefined, { resumeOf: A });
  });

  it("drops the button once resumed", () => {
    render(<TurnStatusLine status="cut-off" turnId={A} resumable={false} ask="x" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("drops the button once this page has sent the turn's resume (a tap, or a resume the server refused)", () => {
    const send = vi.fn();
    render(
      <FollowupContext.Provider value={send}>
        <TurnStatusLine status="cut-off" turnId={A} resumable ask="hooks for meal prep" />
        <TurnStatusLine status="cut-off" turnId={B} resumable ask="another ask" />
      </FollowupContext.Provider>,
    );
    expect(screen.getAllByRole("button", { name: "Retry the rest" })).toHaveLength(2);
    act(() => noteResumeSent(A));
    // Only that turn's: the other cut-off turn still offers its own.
    expect(screen.getAllByRole("button", { name: "Retry the rest" })).toHaveLength(1);
    // The line itself stays on both.
    expect(screen.getAllByText("The answer was cut off.")).toHaveLength(2);
  });

  it("offers nothing outside the composer (no way to send), and nothing for a turn with no ask", () => {
    render(<TurnStatusLine status="cut-off" turnId={A} resumable ask="hooks for meal prep" />);
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    render(
      <FollowupContext.Provider value={vi.fn()}>
        <TurnStatusLine status="cut-off" turnId={A} resumable ask="   " />
      </FollowupContext.Provider>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});

// ─── In the turn ─────────────────────────────────────────────────────────────

const ASK = "how often should I post on tiktok?";
const PARTIAL = "Post three times a week, and keep";
const md = (text: string) => ({ type: "markdown", props: { text } });
const status = (s: string, turnId: string) => ({ type: "turn-status", props: { status: s, turnId } });

function renderTurn(props: ThreadTurnProps, followup?: FollowupHandler) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FollowupContext.Provider value={followup}>
        <ThreadTurn {...props} />
      </FollowupContext.Provider>
    </QueryClientProvider>,
  );
}

describe("a saved turn that did not simply finish", () => {
  it("stopped: its words, then Stopped, and nothing to retry", () => {
    renderTurn({ userTurn: ASK, blocks: [md(PARTIAL), status("stopped", A)], offerResume: true });
    expect(screen.getByText(ASK)).toBeTruthy();
    expect(screen.getByText(PARTIAL)).toBeTruthy();
    expect(screen.getByText("Stopped")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("cut off: its words, the line under them, and Retry the rest sends the turn's own ask naming it", () => {
    const send = vi.fn();
    const { container } = renderTurn({ userTurn: ASK, blocks: [md(PARTIAL), status("cut-off", A)], offerResume: true }, send);
    const line = screen.getByText("The answer was cut off.");
    // Under the words, as the turn ended.
    expect(screen.getByText(PARTIAL).compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry the rest" }));
    expect(send).toHaveBeenCalledWith(ASK, undefined, { resumeOf: A });
  });

  it("cut off, then resumed: the line stays where the break was, with no Retry, and the rest follows", () => {
    renderTurn({ userTurn: ASK, blocks: [md(PARTIAL), status("cut-off", A), status("resumed", A), md("the rest of it.")], offerResume: true }, vi.fn());
    expect(screen.getByText("The answer was cut off.")).toBeTruthy();
    expect(screen.getByText("the rest of it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("cut off, but not the thread's last turn (or a run is in flight): the line alone, no Retry the rest", () => {
    renderTurn({ userTurn: ASK, blocks: [md(PARTIAL), status("cut-off", A)] }, vi.fn());
    expect(screen.getByText("The answer was cut off.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });
});

describe("the thread decides which turn may offer Retry the rest (owner 2026-12-07: last turn only)", () => {
  const cutTurn = { userTurn: ASK, blocks: [md(PARTIAL), status("cut-off", A)] };
  const laterTurn = { userTurn: "what about captions?", blocks: [md("Keep them short.")] };
  const renderStream = (props: Parameters<typeof PersistedThreadStream>[0]) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <FollowupContext.Provider value={vi.fn()}>
          <PersistedThreadStream {...props} />
        </FollowupContext.Provider>
      </QueryClientProvider>,
    );
  };

  it("the last turn, nothing in flight: offered", () => {
    renderStream({ persistedTurns: [laterTurn, cutTurn] });
    expect(screen.getByRole("button", { name: "Retry the rest" })).toBeTruthy();
  });

  it("a newer question after it: not offered", () => {
    renderStream({ persistedTurns: [cutTurn, laterTurn] });
    expect(screen.getByText("The answer was cut off.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("a run in flight under it: not offered", () => {
    renderStream({
      persistedTurns: [cutTurn],
      liveTurn: { userTurn: "another ask", blocks: [], live: { skill: "chat", isStreaming: true, stages: [] } },
    });
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("the video turn after it: not offered", () => {
    renderStream({ persistedTurns: [cutTurn], tail: <p>a video run</p>, tailRunning: true });
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });
});

describe("a live run the route cut off", () => {
  it("draws the same line under its words, and its Retry the rest is the run's own Retry", () => {
    const onRetry = vi.fn();
    const send = vi.fn();
    renderTurn(
      {
        userTurn: ASK,
        blocks: [md(PARTIAL)],
        live: { skill: "chat", isStreaming: false, stages: [], error: CUT_OFF_LINE, cutOff: true, onRetry },
        offerResume: true,
      },
      send,
    );
    const line = screen.getByText("The answer was cut off.");
    expect(screen.getByText(PARTIAL).compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Not the generic failure box: nothing about a run that "dropped out" or a charge.
    expect(screen.queryByText(/Couldn’t finish that run/)).toBeNull();
    expect(screen.queryByText(/nothing was charged/i)).toBeNull();
    // Said once, as it happens.
    expect(screen.getByRole("alert")).toHaveTextContent("The answer was cut off.");
    fireEvent.click(screen.getByRole("button", { name: "Retry the rest" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("cut off before a single word: the line alone, with its Retry", () => {
    const onRetry = vi.fn();
    renderTurn({
      userTurn: ASK,
      blocks: [],
      live: { skill: "chat", isStreaming: false, stages: [], error: CUT_OFF_LINE, cutOff: true, onRetry },
      offerResume: true,
    });
    expect(screen.getByText(ASK)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry the rest" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("not the thread's last turn: the line, with no Retry the rest", () => {
    renderTurn({
      userTurn: ASK,
      blocks: [md(PARTIAL)],
      live: { skill: "chat", isStreaming: false, stages: [], error: CUT_OFF_LINE, cutOff: true, onRetry: vi.fn() },
    });
    expect(screen.getByText("The answer was cut off.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("the run's cut-off is its flag, not its copy: the same words as an ordinary error keep today's box", () => {
    renderTurn({
      userTurn: ASK,
      blocks: [],
      live: { skill: "chat", isStreaming: false, stages: [], error: CUT_OFF_LINE, onRetry: vi.fn() },
      offerResume: true,
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t finish that run.");
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("any other failure keeps today's error copy", () => {
    renderTurn({ userTurn: ASK, blocks: [], live: { skill: "chat", isStreaming: false, stages: [], error: "Chat request failed", onRetry: vi.fn() } });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t finish that run.");
    expect(screen.queryByText("The answer was cut off.")).toBeNull();
  });
});
