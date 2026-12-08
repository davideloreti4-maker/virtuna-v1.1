/**
 * A failed lookup is crossed (live sample D6, 2026-12-08): a web search that timed out used to end ✓ done.
 * The tracker ends it with `failed: true` on its `done` frame — an additive field, so the old reader
 * (#673's live line, which reads `status: "done"` and drops the step) is unchanged — and the deriver
 * crosses it in its working words, the model's question kept. The loop, the tracker, the recorder and the
 * deriver are real; the model stream and the web runner are the scripted I/O boundaries.
 */
import { describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type ChatAgentStreamDeps, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import { createStepTracker, parseStepFrame, type StepFrame } from "@/lib/tools/chat-steps";
import type { WebRunner } from "@/lib/tools/web-tool";
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { deriveSteps, initialSteps } from "@/lib/run-steps/derive";

const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const nameChunk = (index: number, id: string, name: string): StreamChunk => ({ choices: [{ delta: { tool_calls: [{ index, id, function: { name } }] } }] });
const argsChunk = (index: number, args: unknown): StreamChunk => ({ choices: [{ delta: { tool_calls: [{ index, function: { arguments: JSON.stringify(args) } }] } }] });

function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  const fn = vi.fn(async () => {
    const items = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const item of items) yield item;
    })();
  });
  return fn as typeof fn & StreamingChatComplete;
}

/** The loop's step frames, each also sent through a real chat recorder (as the route's `fromLoop` does). */
function turn() {
  const frames: StepFrame[] = [];
  const recorder = createRunRecorder({ skill: "chat", send: () => {} });
  const input: ChatAgentStreamInput = {
    ask: "x",
    context: { platform: "tiktok", profileRow: null, audience: null },
    systemPrompt: "sys",
    onToken: vi.fn(),
    onBlock: (block) => recorder.send("block", { block }),
    onStep: (frame) => {
      frames.push(frame);
      recorder.send("step", frame);
    },
  };
  return { frames, recorder, input };
}
const deps = (streamComplete: StreamingChatComplete, web: WebRunner): ChatAgentStreamDeps => ({ streamComplete, model: "test-model", seed: 1, skills: [], web });

describe("the step tracker's fail", () => {
  it("ends the step once, on a `done` frame marked failed; nothing after it", () => {
    const frames: StepFrame[] = [];
    const steps = createStepTracker((f) => frames.push(f));
    steps.start("1:0", "web");
    steps.detail("1:0", "best time to post");
    steps.fail("1:0");
    steps.fail("1:0");
    steps.done("1:0");
    steps.closeAll();
    expect(frames).toEqual([
      { id: "1:0", kind: "web", status: "active" },
      { id: "1:0", kind: "web", detail: "best time to post", status: "active" },
      { id: "1:0", kind: "web", status: "done", failed: true },
    ]);
  });

  it("a step not open (never started, or already done): nothing", () => {
    const frames: StepFrame[] = [];
    const steps = createStepTracker((f) => frames.push(f));
    steps.fail("9:9");
    steps.start("1:0", "page");
    steps.done("1:0");
    steps.fail("1:0");
    expect(frames.map((f) => f.status)).toEqual(["active", "done"]);
    expect(frames.some((f) => f.failed)).toBe(false);
  });
});

describe("parseStepFrame and the failed mark", () => {
  it("keeps `failed: true` on a done frame; the status stays `done`, so the old live line still ends the step", () => {
    expect(parseStepFrame({ id: "1:0", kind: "web", status: "done", failed: true })).toEqual({ id: "1:0", kind: "web", status: "done", failed: true });
  });

  it("drops a `failed` that is not true, and never a new status value", () => {
    expect(parseStepFrame({ id: "1:0", kind: "web", status: "done", failed: "yes" })).toEqual({ id: "1:0", kind: "web", status: "done" });
    expect(parseStepFrame({ id: "1:0", kind: "web", status: "done", failed: false })).toEqual({ id: "1:0", kind: "web", status: "done" });
    expect(parseStepFrame({ id: "1:0", kind: "web", status: "failed" })).toBeNull();
  });
});

describe("the deriver crosses a failed lookup", () => {
  it.each([
    ["web", "best time to post", { query: "best time to post" }, "Searching the web"],
    ["page", "lidl.de", { pages: ["lidl.de"] }, "Reading a page"],
    ["library", "meal prep", { query: "meal prep" }, "Looking through proven videos"],
  ] as const)("%s: crossed in its working words, its argument kept", (kind, detail, evidence, working) => {
    let state = initialSteps("chat");
    state = deriveSteps(state, { type: "chat-step", frame: { id: "1:0", kind, detail, status: "active" } }).state;
    const out = deriveSteps(state, { type: "chat-step", frame: { id: "1:0", kind, status: "done", failed: true } });
    expect(out.changed).toEqual([{ id: "tool:1:0", words: working, status: "failed", evidence }]);
  });

  it("a failed frame for a call that never ran (no detail before it) is no step", () => {
    expect(deriveSteps(initialSteps("chat"), { type: "chat-step", frame: { id: "1:0", kind: "web", status: "done", failed: true } }).changed).toEqual([]);
  });
});

describe("runChatAgentStream: a lookup whose result is not ok", () => {
  it("a web search that timed out: its done frame is marked failed, and the turn's steps show the cross", async () => {
    const { frames, recorder, input } = turn();
    const web = vi.fn<WebRunner>(async () => ({ ok: false, error: "timed out" }));
    const stream = scripted([[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "TikTok max upload length" })], [textChunk("I could not look that up.")]]);

    const res = await runChatAgentStream(input, deps(stream, web));

    expect(frames).toEqual([
      { id: "1:0", kind: "web", status: "active" },
      { id: "1:0", kind: "web", detail: "TikTok max upload length", status: "active" },
      { id: "1:0", kind: "web", status: "done", failed: true },
    ]);
    expect(recorder.steps()).toEqual([{ id: "tool:1:0", words: "Searching the web", status: "failed", evidence: { query: "TikTok max upload length" } }]);
    // The model still reads the failure, as before.
    expect(res.toolCalls).toContainEqual(expect.objectContaining({ name: "web_search", ran: false, note: "timed out" }));
  });

  it("a page that would not load: crossed too", async () => {
    const { frames, recorder, input } = turn();
    const stream = scripted([[nameChunk(0, "p1", "read_page"), argsChunk(0, { url: "https://www.lidl.de/offers" })], [textChunk("ok")]]);
    await runChatAgentStream(input, deps(stream, vi.fn<WebRunner>(async () => ({ ok: false, error: "the page did not load" }))));
    expect(frames.at(-1)).toEqual({ id: "1:0", kind: "page", status: "done", failed: true });
    expect(recorder.steps()).toEqual([{ id: "tool:1:0", words: "Reading a page", status: "failed", evidence: { pages: ["lidl.de"] } }]);
  });

  it("a lookup that answered ends done, never marked", async () => {
    const { frames, recorder, input } = turn();
    const stream = scripted([[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" })], [textChunk("ok")]]);
    await runChatAgentStream(input, deps(stream, vi.fn<WebRunner>(async () => ({ ok: true, answer: "x", sources: [{ url: "https://later.com/a" }] }))));
    expect(frames.some((f) => f.failed)).toBe(false);
    expect(recorder.steps().map((s) => [s.words, s.status])).toEqual([
      ["Searched the web", "done"],
      ["Read these pages", "done"],
    ]);
  });
});
