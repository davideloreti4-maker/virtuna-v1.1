/**
 * derive-sources-step.test.ts — the library step of a prefetched answer (CHAT_LIBRARY_PREFETCH, Task 15 fix round 1):
 * it shows only when Sources show, at the end, with no detail line. The loop starts a library step with no query,
 * sends the Sources block, then ends the step; the block vouches for it (`sources-shown`), as a composed card vouches
 * for its card step. Without the block, no step. A library search with a query is unchanged.
 */
import { describe, expect, it } from "vitest";
import { deriveSteps, initialSteps, type StepEvent, type StepsState } from "@/lib/run-steps/derive";
import { createRunRecorder } from "@/lib/run-steps/recorder";
import type { StepKind } from "@/lib/tools/chat-steps";

function run(events: StepEvent[]): { state: StepsState; sent: Array<[string, string, string]> } {
  let state = initialSteps("chat");
  const sent: Array<[string, string, string]> = [];
  for (const event of events) {
    const out = deriveSteps(state, event);
    state = out.state;
    for (const s of out.changed) sent.push([s.id, s.status, s.words]);
  }
  return { state, sent };
}
const chatStep = (id: string, kind: StepKind, status: "active" | "done", detail?: string): StepEvent => ({
  type: "chat-step",
  frame: { id, kind, status, ...(detail ? { detail } : {}) },
});

describe("the library step that Sources vouch for", () => {
  it("no query, Sources out before it ended: 'Looked through proven videos', done, with no evidence", () => {
    const { state, sent } = run([chatStep("0:0", "library", "active"), { type: "sources-shown" }, chatStep("0:0", "library", "done")]);
    expect(sent).toEqual([["tool:0:0", "done", "Looked through proven videos"]]);
    expect(state.steps).toEqual([{ id: "tool:0:0", words: "Looked through proven videos", status: "done" }]);
  });

  it("no Sources, or Sources from before it started: no step", () => {
    expect(run([chatStep("0:0", "library", "active"), chatStep("0:0", "library", "done")]).state.steps).toEqual([]);
    expect(run([{ type: "sources-shown" }, chatStep("0:0", "library", "active"), chatStep("0:0", "library", "done")]).state.steps).toEqual([]);
  });

  it("a search refused after an earlier one's Sources leaves no step (its start clears the mark)", () => {
    const { state } = run([
      chatStep("1:0", "library", "active"),
      chatStep("1:0", "library", "active", "pottery rewatch"),
      chatStep("1:0", "library", "done"),
      { type: "sources-shown" },
      chatStep("2:0", "library", "active"),
      chatStep("2:0", "library", "done"),
    ]);
    expect(state.steps.map((s) => s.id)).toEqual(["tool:1:0"]);
  });

  it("a search with a query is a step from its query, as before", () => {
    const { state } = run([chatStep("1:0", "library", "active"), chatStep("1:0", "library", "active", "pottery rewatch"), chatStep("1:0", "library", "done")]);
    expect(state.steps).toEqual([{ id: "tool:1:0", words: "Looked through proven videos", status: "done", evidence: { query: "pottery rewatch" } }]);
  });

  it("the recorder: a corpus-references block between the step's start and end makes the run-step", () => {
    const frames: Array<[string, unknown]> = [];
    const recorder = createRunRecorder({ skill: "chat", send: (event, data) => frames.push([event, data]) });
    recorder.send("step", { id: "0:0", kind: "library", status: "active" });
    recorder.send("block", { block: { type: "corpus-references", props: { query: "q", warrant: "topical", sources: [] } } });
    recorder.send("step", { id: "0:0", kind: "library", status: "done" });
    expect(frames.filter(([e]) => e === "run-step").map(([, d]) => d)).toEqual([
      { id: "tool:0:0", words: "Looked through proven videos", status: "done" },
    ]);
  });
});
