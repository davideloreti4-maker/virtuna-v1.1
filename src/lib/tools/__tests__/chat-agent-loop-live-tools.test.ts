/**
 * chat-agent-loop-live-tools.test.ts — the chat's live tools in the loop (spec 2026-12-10-router-askback-tools §5):
 * read_video, find_videos and read_creator are bound only when the route asks for them (`liveTools`, the
 * CHAT_APIFY_TOOLS flag) on a turn the artefact guard does not cover, at most one runs a turn, they are withdrawn
 * once one ran and on the last round, and what the runner returns reaches the model (a paused day as the sentence
 * to tell the creator) and the creator (its blocks, kept for the save). The streamed model and the live runner are
 * the loop's I/O boundaries and are scripted; binding, servicing, the leash, withdrawal and steps are the real code.
 */
import { describe, expect, it, vi } from "vitest";
import {
  runChatAgentStream,
  type ChatAgentStreamDeps,
  type ChatAgentStreamInput,
  type StreamChunk,
  type StreamingChatComplete,
} from "@/lib/tools/chat-agent-loop";
import type { StepFrame } from "@/lib/tools/chat-steps";
import type { SkillTool } from "@/lib/tools/skill-dispatch";
import type { LiveToolResult, LiveToolRunner } from "@/lib/tools/live-tools";

/** A generator: a turn that binds one can make things, so the artefact guard does not cover it. */
const hooks: SkillTool = {
  name: "generate_hooks",
  skillKey: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
};

const LIVE = ["read_video", "find_videos", "read_creator"];
const VIDEO = "https://www.tiktok.com/@example_creator/video/7000000000000000001";

const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const toolCall = (index: number, id: string, name: string, args: unknown): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } }] } }],
});

function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  const fn = vi.fn(async (_params: Record<string, unknown>) => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  });
  return fn as typeof fn & StreamingChatComplete;
}

const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
  ask: "why did this video work?",
  context: { platform: "tiktok", profileRow: { niche_primary: "meal prep" }, audience: null },
  systemPrompt: "sys",
  onToken: vi.fn(),
  onBlock: vi.fn(),
  liveTools: true,
  ...over,
});

const deps = (streamComplete: StreamingChatComplete, over: Partial<ChatAgentStreamDeps> = {}): ChatAgentStreamDeps => ({
  streamComplete,
  model: "test-model",
  seed: 1,
  skills: [hooks],
  web: null,
  ...over,
});

const toolNames = (params: Record<string, unknown>) =>
  ((params.tools as { function?: { name?: string } }[] | undefined) ?? []).map((t) => t.function?.name);
const systemOf = (params: Record<string, unknown>) => (params.messages as Array<{ role: string; content: string }>)[0]!.content;
const toolResults = (params: Record<string, unknown>) =>
  (params.messages as Array<{ role: string; tool_call_id?: string; content?: string }>).filter((m) => m.role === "tool");

const read: LiveToolRunner = async () => ({ ok: true, result: { said: "the opening line", beats: 3 } });

describe("runChatAgentStream [live tools: binding]", () => {
  it("not bound without `liveTools`, even with a runner: no tool, no directive line", async () => {
    const stream = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input({ liveTools: undefined }), deps(stream, { live: vi.fn(read) }));
    const params = stream.mock.calls[0]![0];
    for (const name of LIVE) expect(toolNames(params)).not.toContain(name);
    expect(systemOf(params)).not.toContain("LIVE TOOLS");
  });

  it("bound with it: the three tools and the directive line", async () => {
    const stream = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input(), deps(stream, { live: vi.fn(read) }));
    const params = stream.mock.calls[0]![0];
    expect(toolNames(params)).toEqual(expect.arrayContaining(LIVE));
    expect(systemOf(params)).toContain(
      " LIVE TOOLS: read_video reads a video from its link, find_videos searches TikTok or Instagram live for proven videos " +
        "when the library has none that fit, read_creator reads a creator's recent posts. One of them per turn at most; each takes a while, so say " +
        "in a few words what you are doing before you call it. Use what they return, cite the creators and numbers they return, " +
        "and never invent one.",
    );
  });

  it("off is byte-identical: `liveTools: false` sends the very request an input without the field sends", async () => {
    const without = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input({ liveTools: undefined }), deps(without));
    const off = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input({ liveTools: false }), deps(off));
    expect(JSON.stringify(off.mock.calls[0]![0])).toBe(JSON.stringify(without.mock.calls[0]![0]));
  });

  it("never bound on a sealed (anonymous) turn, and the request is the one it sends today", async () => {
    const today = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input({ liveTools: undefined }), deps(today, { skills: [], sealedVisitor: true }));
    const sealed = scripted([[textChunk("ok")]]);
    const live = vi.fn(read);
    await runChatAgentStream(input(), deps(sealed, { skills: [], sealedVisitor: true, live }));
    expect(JSON.stringify(sealed.mock.calls[0]![0])).toBe(JSON.stringify(today.mock.calls[0]![0]));
    for (const name of LIVE) expect(toolNames(sealed.mock.calls[0]![0])).not.toContain(name);
  });

  it("a sealed turn that calls one anyway runs nothing", async () => {
    const stream = scripted([[toolCall(0, "v1", "read_video", { url: VIDEO })], [textChunk("I cannot read that here.")]]);
    const live = vi.fn(read);
    const res = await runChatAgentStream(input(), deps(stream, { skills: [], sealedVisitor: true, live }));
    expect(live).not.toHaveBeenCalled();
    expect(res.toolCalls).toContainEqual(expect.objectContaining({ name: "read_video", ran: false }));
  });

  it("independent of the router: bound beside ask_user in router mode", async () => {
    const stream = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input({ routerMode: true }), deps(stream, { live: vi.fn(read) }));
    expect(toolNames(stream.mock.calls[0]![0])).toEqual(expect.arrayContaining([...LIVE, "ask_user"]));
  });
});

describe("runChatAgentStream [live tools: servicing]", () => {
  it("a call runs the runner with its parsed arguments and the turn's context, and the model reads the result", async () => {
    const stream = scripted([
      [textChunk("Reading the video now."), toolCall(0, "v1", "read_video", { url: VIDEO })],
      [textChunk("It opens on the result.")],
    ]);
    const live = vi.fn(read);
    const controller = new AbortController();

    const res = await runChatAgentStream(input(), deps(stream, { live, signal: controller.signal }));

    expect(live).toHaveBeenCalledTimes(1);
    expect(live).toHaveBeenCalledWith("read_video", { url: VIDEO }, { platform: "tiktok", niche: "meal prep", signal: controller.signal });
    expect(toolResults(stream.mock.calls[1]![0])).toEqual([
      { role: "tool", tool_call_id: "v1", content: JSON.stringify({ said: "the opening line", beats: 3 }) },
    ]);
    expect(res.toolCalls).toContainEqual({ name: "read_video", ran: true });
    expect(res.text).toBe("Reading the video now.\n\nIt opens on the result.");
  });

  it("no niche on the profile is null; no signal is none", async () => {
    const stream = scripted([[toolCall(0, "f1", "find_videos", { query: "air fryer dinners" })], [textChunk("ok")]]);
    const live = vi.fn(read);
    await runChatAgentStream(input({ context: { platform: "instagram", profileRow: null, audience: null } }), deps(stream, { live }));
    expect(live).toHaveBeenCalledWith("find_videos", { query: "air fryer dinners" }, { platform: "instagram", niche: null });
  });

  it("malformed arguments reach the runner as an empty object (the tool says what is missing)", async () => {
    const stream = scripted([[toolCall(0, "c1", "read_creator", "{not json")], [textChunk("ok")]]);
    const live = vi.fn(read);
    await runChatAgentStream(input(), deps(stream, { live }));
    expect(live.mock.calls[0]![1]).toEqual({});
  });

  it("one live tool a turn: a second call in the same round gets 'one live tool per turn', and every call one result", async () => {
    const stream = scripted([
      [toolCall(0, "v1", "read_video", { url: VIDEO }), toolCall(1, "c1", "read_creator", { handle: "example_creator", platform: "tiktok" })],
      [textChunk("Here is what the video does.")],
    ]);
    const live = vi.fn(read);

    const res = await runChatAgentStream(input(), deps(stream, { live }));

    expect(live).toHaveBeenCalledTimes(1);
    const results = toolResults(stream.mock.calls[1]![0]);
    expect(results.map((r) => r.tool_call_id)).toEqual(["v1", "c1"]);
    expect(results[1]!.content).toContain("one live tool per turn");
    expect(res.toolCalls).toContainEqual(expect.objectContaining({ name: "read_creator", ran: false }));
  });

  it("withdrawn once one ran: the next round is offered none, and a call to one anyway is refused", async () => {
    const stream = scripted([
      [toolCall(0, "v1", "read_video", { url: VIDEO })],
      [toolCall(0, "f1", "find_videos", { query: "air fryer dinners" })],
      [textChunk("Done.")],
    ]);
    const live = vi.fn(read);

    await runChatAgentStream(input(), deps(stream, { live }));

    expect(toolNames(stream.mock.calls[0]![0])).toEqual(expect.arrayContaining(LIVE));
    for (const name of LIVE) expect(toolNames(stream.mock.calls[1]![0])).not.toContain(name);
    expect(live).toHaveBeenCalledTimes(1);
    expect(toolResults(stream.mock.calls[2]![0]).at(-1)!.content).toContain("one live tool per turn");
  });

  it("withdrawn on the last round, and a call to one there anyway spends nothing (no round would read it)", async () => {
    const stream = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input(), deps(stream, { live: vi.fn(read), maxRounds: 1 }));
    for (const name of LIVE) expect(toolNames(stream.mock.calls[0]![0])).not.toContain(name);

    const late = scripted([[toolCall(0, "v1", "read_video", { url: VIDEO })]]);
    const live = vi.fn(read);
    const res = await runChatAgentStream(input(), deps(late, { live, maxRounds: 1 }));
    expect(live).not.toHaveBeenCalled();
    expect(res.toolCalls).toContainEqual({ name: "read_video", ran: false, note: "no live tool on this round" });
  });

  it("a paused day reaches the model as the sentence to tell the creator", async () => {
    const paused: LiveToolResult = {
      ok: false,
      error: "live search is paused for today",
      tell_the_creator: "Live search is paused for today. It opens again tomorrow.",
    };
    const stream = scripted([[toolCall(0, "f1", "find_videos", { query: "air fryer dinners" })], [textChunk("Live search is paused for today.")]]);

    const res = await runChatAgentStream(input(), deps(stream, { live: vi.fn(async () => paused) }));

    expect(JSON.parse(toolResults(stream.mock.calls[1]![0])[0]!.content!)).toEqual({
      error: "live search is paused for today",
      tell_the_creator: "Live search is paused for today. It opens again tomorrow.",
    });
    expect(res.toolCalls).toContainEqual({ name: "find_videos", ran: false, note: "live search is paused for today" });
  });

  it("a runner that throws is a failed call the model can explain, not a failed turn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stream = scripted([[toolCall(0, "v1", "read_video", { url: VIDEO })], [textChunk("That video would not load.")]]);
    const live: LiveToolRunner = async () => {
      throw new Error("socket hang up");
    };

    const res = await runChatAgentStream(input(), deps(stream, { live }));

    expect(JSON.parse(toolResults(stream.mock.calls[1]![0])[0]!.content!)).toMatchObject({ error: expect.any(String) });
    expect(res.toolCalls).toContainEqual(expect.objectContaining({ name: "read_video", ran: false }));
    expect(res.text).toBe("That video would not load.");
    warn.mockRestore();
  });

  it("blocks the runner returns are emitted and kept for the save; a block the registry refuses is dropped", async () => {
    const sources = { type: "web-sources", props: { sources: [{ url: "https://example.com/a", title: "A" }] } };
    const stream = scripted([[toolCall(0, "f1", "find_videos", { query: "air fryer dinners" })], [textChunk("Found two.")]]);
    const onBlock = vi.fn();
    const live: LiveToolRunner = async () => ({ ok: true, result: { found: 2 }, blocks: [sources, { type: "no-such-block", props: {} }] });

    const res = await runChatAgentStream(input({ onBlock }), deps(stream, { live }));

    expect(onBlock.mock.calls.map(([b]) => b)).toEqual([sources]);
    expect(res.uiBlocks).toEqual([sources]);
    // The model reads the result alone.
    expect(toolResults(stream.mock.calls[1]![0])[0]!.content).toBe(JSON.stringify({ found: 2 }));
  });

  it("a Stop that lands while the tool is out: its blocks are not shown or saved, and no further round runs", async () => {
    const controller = new AbortController();
    const sources = { type: "web-sources", props: { sources: [{ url: "https://example.com/a" }] } };
    const stream = scripted([[toolCall(0, "f1", "find_videos", { query: "q" })], [textChunk("never")]]);
    const onBlock = vi.fn();
    const live: LiveToolRunner = async () => {
      controller.abort();
      return { ok: true, result: {}, blocks: [sources] };
    };

    const res = await runChatAgentStream(input({ onBlock }), deps(stream, { live, signal: controller.signal }));

    expect(onBlock).not.toHaveBeenCalled();
    expect(res.uiBlocks).toEqual([]);
    expect(stream).toHaveBeenCalledTimes(1);
  });
});

describe("runChatAgentStream [live tools: steps]", () => {
  const stepsOf = async (rounds: StreamChunk[][], live: LiveToolRunner) => {
    const frames: StepFrame[] = [];
    await runChatAgentStream(input({ onStep: (f) => frames.push(f) }), deps(scripted(rounds), { live }));
    return frames;
  };

  it("each tool is a step of its own kind, with its detail, ended once", async () => {
    expect(await stepsOf([[toolCall(0, "v1", "read_video", { url: VIDEO })], [textChunk("ok")]], read)).toEqual([
      { id: "1:0", kind: "video", status: "active" },
      { id: "1:0", kind: "video", detail: "tiktok.com", status: "active" },
      { id: "1:0", kind: "video", status: "done" },
    ]);
    expect(await stepsOf([[toolCall(0, "f1", "find_videos", { query: "air fryer dinners" })], [textChunk("ok")]], read)).toEqual([
      { id: "1:0", kind: "find", status: "active" },
      { id: "1:0", kind: "find", detail: "air fryer dinners", status: "active" },
      { id: "1:0", kind: "find", status: "done" },
    ]);
    expect(
      await stepsOf([[toolCall(0, "c1", "read_creator", { handle: "example_creator", platform: "tiktok" })], [textChunk("ok")]], read),
    ).toEqual([
      { id: "1:0", kind: "creator", status: "active" },
      { id: "1:0", kind: "creator", detail: "@example_creator", status: "active" },
      { id: "1:0", kind: "creator", status: "done" },
    ]);
  });

  it("a call that came back not ok is crossed; a refused second call never ran (no detail)", async () => {
    const paused: LiveToolRunner = async () => ({ ok: false, error: "live search is paused for today" });
    expect(
      await stepsOf(
        [[toolCall(0, "f1", "find_videos", { query: "q" }), toolCall(1, "v1", "read_video", { url: VIDEO })], [textChunk("ok")]],
        paused,
      ),
    ).toEqual([
      { id: "1:0", kind: "find", status: "active" },
      { id: "1:1", kind: "video", status: "active" },
      { id: "1:0", kind: "find", detail: "q", status: "active" },
      { id: "1:0", kind: "find", status: "done", failed: true },
      { id: "1:1", kind: "video", status: "done" },
    ]);
  });
});
