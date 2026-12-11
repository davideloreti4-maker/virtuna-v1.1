/** @vitest-environment happy-dom */
/**
 * The side question's answer, drawn (Part 2 follow-up, Task 13), through the real `ThreadTurn` export: a run turn
 * whose text is marked `sideAnswer` shows it under the cards, live once the cards are in and after a reload, with no
 * Copy of its own; the rest of the turn's prose stays hidden. The network is a stand-in that never answers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";
import { resetLanding } from "@/lib/thread-next/landing";
import { IDEAS_4, md, runHeader } from "./fixtures/answers";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  resetLanding();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ASK = "ideas for a bakery, and how often should I post?";
const ANSWER = "Post four or five times a week. Keep the days steady so your audience knows when to look.";
const NARRATION = "Here are four ideas built on your bakery.";
const answer = (origin?: string) => ({ type: "markdown", props: { text: ANSWER, ...(origin ? { origin } : {}), sideAnswer: true } });

function draw(props: ThreadTurnProps) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (p: ThreadTurnProps) => (
    <QueryClientProvider client={qc}>
      <ThreadTurn showFollowups={false} {...p} />
    </QueryClientProvider>
  );
  const r = render(ui(props));
  return { ...r, rerender: (p: ThreadTurnProps) => r.rerender(ui(p)) };
}
const cards = () => [...document.querySelectorAll('[data-answer="card"]')];
const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("a run turn with a side answer", () => {
  it("after a reload: the ideas card, then the answer under it; the narration is not drawn; no turn Copy", () => {
    draw({ userTurn: ASK, blocks: [runHeader("ideas"), ...IDEAS_4, md(NARRATION, "chat-agent"), answer("chat-agent")] });
    expect(cards()).toHaveLength(1);
    const words = screen.getByText(ANSWER);
    expect(follows(cards()[0]!, words)).toBe(true);
    expect(screen.queryByText(NARRATION)).toBeNull();
    expect(document.querySelector('[data-part="turn-actions"]')).toBeNull();
  });

  it("live: nothing while the run works; once its cards are in, the answer streams under them", () => {
    const working = { skill: "ideas" as const, isStreaming: true, stages: [{ name: "Generating", status: "active" as const }] };
    const { rerender } = draw({ userTurn: ASK, blocks: [runHeader("ideas")], live: working });
    expect(cards()).toHaveLength(0);
    rerender({
      userTurn: ASK,
      blocks: [...IDEAS_4, { type: "markdown", props: { text: "Post four or five", sideAnswer: true } }],
      live: { ...working, stages: [{ name: "Generating", status: "done" }] },
    });
    expect(cards()).toHaveLength(1);
    expect(follows(cards()[0]!, screen.getByText("Post four or five"))).toBe(true);
    rerender({ userTurn: ASK, blocks: [...IDEAS_4, answer()], live: { ...working, isStreaming: false, stages: [] } });
    expect(follows(cards()[0]!, screen.getByText(ANSWER))).toBe(true);
  });

  it("without the marker the same turn shows only its card (today)", () => {
    draw({ userTurn: ASK, blocks: [runHeader("ideas"), ...IDEAS_4, md(ANSWER, "chat-agent")] });
    expect(cards()).toHaveLength(1);
    expect(screen.queryByText(ANSWER)).toBeNull();
  });
});
