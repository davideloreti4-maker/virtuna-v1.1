/** @vitest-environment happy-dom */

/**
 * The chat's live line (spec 2026-12-07-chat-step-progress §4.5, §4.6): a step's words take "Thinking"'s place
 * before the first word, and the working mark's place under words already written; a named run keeps its own
 * words. A composed card shows the moment it lands, its closing line streaming under it. Reached through the
 * real `ThreadTurn` (flag on).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type LiveRun, type ThreadTurnProps } from "@/components/thread/thread-turn";
import { composed, md, runHeader } from "./fixtures/answers";

afterEach(() => cleanup());

function renderTurn(props: ThreadTurnProps) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (p: ThreadTurnProps) => (
    <QueryClientProvider client={qc}>
      <ThreadTurn {...p} />
    </QueryClientProvider>
  );
  const r = render(ui(props));
  return { ...r, rerender: (p: ThreadTurnProps) => r.rerender(ui(p)) };
}

const live = (over: Partial<LiveRun> = {}): LiveRun => ({ skill: "chat", isStreaming: true, stages: [], ...over });
const marks = (c: HTMLElement) => [...c.querySelectorAll('[data-part="audience-mark"]')];
const cards = (c: HTMLElement) => c.querySelectorAll('[data-answer="card"]');

describe("the step line", () => {
  it("before the first word, a step's words take Thinking's place", () => {
    renderTurn({ userTurn: "q", blocks: [], live: live({ step: { kind: "web", detail: "TikTok's max upload length" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Searching the web: TikTok's max upload length");
    expect(screen.queryByText("Thinking")).toBeNull();
  });

  it("says the step alone until its words come", () => {
    renderTurn({ userTurn: "q", blocks: [], live: live({ step: { kind: "library" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Looking through proven videos");
  });

  it("with no step, the wait still says Thinking", () => {
    renderTurn({ userTurn: "q", blocks: [], live: live() });
    expect(screen.getByRole("status")).toHaveTextContent("Thinking");
  });

  // The rail (spec 2026-12-07 §9, live sample D3): the step's words are the rail's working row in the run's
  // region above the words, never a line of their own under them (that line flashed for ~0.5 s before the
  // step's checkpoint arrived); one place says it, so no working mark under the words either.
  it("under words already written, the step says itself on the rail above them, and the words take no working mark", () => {
    const { container } = renderTurn({ userTurn: "q", blocks: [md("Checking this week's prices.")], live: live({ step: { kind: "page", detail: "lidl.de" } }) });
    expect(container.textContent).toContain("Checking this week's prices.");
    expect(container.querySelector('[data-part="run-status"]')).toBeNull();
    const region = screen.getAllByRole("status")[0]!;
    const row = region.querySelector<HTMLElement>('[data-part="run-working"]')!;
    expect(row.querySelector('[data-part="step-words"]')).toHaveTextContent("Reading lidl.de");
    expect(row.compareDocumentPosition(container.querySelector(".md")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(marks(container)).toHaveLength(0);
  });

  it("once the step ends, the words keep the working mark and no line", () => {
    const { container } = renderTurn({ userTurn: "q", blocks: [md("Checking this week's prices.")], live: live({ step: null }) });
    expect(container.querySelector('[data-part="run-status"]')).toBeNull();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(marks(container)).toHaveLength(1);
    expect(marks(container)[0]).toHaveAttribute("data-state", "working");
  });

  it("a named run keeps its own words: a step never speaks over it", () => {
    renderTurn({ userTurn: "hooks for meal prep", blocks: [runHeader("hooks")], live: live({ skill: "hooks", step: { kind: "web" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Writing hooks");
  });
});

describe("a composed card while the turn streams", () => {
  it("shows the moment it lands, with its closing line under it as it streams; the chips wait for the end", () => {
    const { container, rerender } = renderTurn({ userTurn: "compare my hooks", blocks: [], live: live({ step: { kind: "card" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Putting it in a card");
    expect(cards(container)).toHaveLength(0);

    rerender({ userTurn: "compare my hooks", blocks: [composed(), md("Open with")], live: live() });
    expect(cards(container)).toHaveLength(1);
    expect(container.textContent).toContain("Open with");
    expect(screen.queryByText("Thinking")).toBeNull();
    expect(screen.queryByTestId("followup-row")).toBeNull();

    rerender({ userTurn: "compare my hooks", blocks: [composed(), md("Open with the cost.")], live: live({ isStreaming: false }) });
    expect(cards(container)).toHaveLength(1);
    expect(screen.getByText("Open with the cost.")).toBeTruthy();
    expect(screen.getByTestId("followup-row")).toBeTruthy();
  });

  it("its web Sources row waits for the end, as a plain answer's does (spec §4.4)", () => {
    const sources = { type: "web-sources", props: { sources: [{ url: "https://support.tiktok.com/en/camera" }] } };
    const row = (c: HTMLElement) => c.querySelector('[data-part="web-sources"]');
    const { container, rerender } = renderTurn({ userTurn: "compare my hooks", blocks: [sources, composed(), md("Open with")], live: live() });
    expect(cards(container)).toHaveLength(1);
    expect(row(container)).toBeNull();

    rerender({ userTurn: "compare my hooks", blocks: [sources, composed(), md("Open with the cost.")], live: live({ isStreaming: false }) });
    expect(row(container)).not.toBeNull();
  });
});
