/**
 * Router mode (Part 2): the chat model is offered no generator, a routed run is a synthesized tool call the loop
 * executes through its own gate/bill/write path, a routed field is the request_input field, a router panel ends
 * the turn with its block. The streamed model and the skill runner are the I/O boundaries and are scripted.
 */
import { describe, expect, it, vi } from "vitest";
import { runChatAgentStream, ROUTED_CALL_ID, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";

const hookBlock = { type: "hook-card", props: { hookLine: "I tried meal prep for 30 days" } };
const makeHooks = (): SkillTool => ({
  name: "generate_hooks",
  skillKey: "hooks",
  billable: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [hookBlock], warnings: [] })),
});
const read: SkillTool = {
  name: "read_concept", skillKey: "read", billable: "read", primaryArg: "draft",
  schema: { type: "function", function: { name: "read_concept", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
};
const text = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  const fn = vi.fn(async (_p: Record<string, unknown>) => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () { for (const c of chunks) yield c; })();
  });
  return fn as typeof fn & StreamingChatComplete;
}
const billing = () => ({ gate: vi.fn(async () => ({ allowed: true, tier: null })), bill: vi.fn(async () => {}) });
const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
  ask: "5 hooks about meal prep", context: { platform: "tiktok", profileRow: null, audience: null },
  systemPrompt: "sys", onToken: vi.fn(), onBlock: vi.fn(), routerMode: true, ...over,
});
/** The request messages, as far as these tests read them. */
type Msg = { role?: string; tool_call_id?: string; tool_calls?: Array<{ id?: string; function?: { name?: string } }> };
const names = (p: Record<string, unknown>) => ((p.tools as { function?: { name?: string } }[]) ?? []).map((t) => t.function?.name);

describe("runChatAgentStream [router mode]", () => {
  it("offers no generator, keeps analysis skills and request_input, never pins", async () => {
    const stream = scripted([[text("Sure.")]]);
    await runChatAgentStream(input(), { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks(), read], billing: billing(), web: null });
    const p = stream.mock.calls[0]![0];
    expect(names(p)).not.toContain("generate_hooks");
    expect(names(p)).toContain("read_concept");
    expect(names(p)).toContain("request_input");
    expect(p.tool_choice).toBe("auto");
    expect(JSON.stringify(p.messages)).toContain("The app makes ideas, hooks and scripts");
  });

  it("runs a routed skill as a synthesized call: gate, write, bill, cards, then the closing round", async () => {
    const hooks = makeHooks();
    const bill = billing();
    const persistRun = vi.fn(async () => {});
    const onDispatch = vi.fn();
    const stream = scripted([[text("The meal prep one opens strongest.")]]);
    const res = await runChatAgentStream(
      input({ routed: { kind: "run", skill: "hooks", args: { topic: "meal prep", count: 5 }, alsoAnswer: false }, onDispatch }),
      { streamComplete: stream, model: "m", seed: 1, skills: [hooks], billing: bill, persistRun, web: null },
    );
    expect(hooks.run).toHaveBeenCalledWith({ topic: "meal prep", count: 5 }, expect.anything());
    expect(bill.gate).toHaveBeenCalledWith("hooks");
    expect(persistRun).toHaveBeenCalledTimes(1);
    expect(bill.bill).toHaveBeenCalledWith("hooks", null);
    expect(onDispatch).toHaveBeenCalledWith("hooks");
    expect(stream).toHaveBeenCalledTimes(1);
    const msgs = stream.mock.calls[0]![0].messages as Msg[];
    const call = msgs.find((m) => m.tool_calls)!;
    expect(call.tool_calls![0]).toMatchObject({ id: ROUTED_CALL_ID, function: { name: "generate_hooks" } });
    expect(msgs.find((m) => m.role === "tool")!.tool_call_id).toBe(ROUTED_CALL_ID);
    expect(res.skillRuns).toHaveLength(1);
    expect(res.text).toBe("The meal prep one opens strongest.");
  });

  it("a refused gate runs nothing and the closing round relays it", async () => {
    const hooks = makeHooks();
    const bill = { gate: vi.fn(async () => ({ allowed: false, reason: "You've hit this week's limit." })), bill: vi.fn(async () => {}) };
    const stream = scripted([[text("You've hit this week's limit.")]]);
    await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [hooks], billing: bill, web: null });
    expect(hooks.run).not.toHaveBeenCalled();
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("this week's usage is used up");
  });

  it("also_answer asks for the answer first and allows 900 characters", async () => {
    const long = "a".repeat(800);
    const stream = scripted([[text(long)]]);
    const res = await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: true } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("also asks a question");
    expect(res.text).toBe(long);
  });

  it("a routed field shows the prefilled input-request and the model writes one line", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[text("Paste it in the field.")]]);
    const res = await runChatAgentStream(
      input({ onBlock, routed: { kind: "field", action: "remix", prefill: "https://www.tiktok.com/@a/video/7000000000000000000" } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ type: "input-request", props: expect.objectContaining({ action: "remix" }) }));
    expect(res.uiBlocks).toHaveLength(1);
  });

  it("a router panel ends the turn with its block and no model call", async () => {
    const block = { type: "ask-user", props: { askId: "00000000-0000-4000-8000-000000000001" } };
    const stream = scripted([[text("never")]]);
    const res = await runChatAgentStream(input({ routed: { kind: "ask", block } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(stream).not.toHaveBeenCalled();
    expect(res.uiBlocks).toEqual([block]);
    expect(res.text).toBe("");
  });

  it("replays a prior generator run as a tool exchange even though the generator is not offered", async () => {
    const stream = scripted([[text("ok")]]);
    await runChatAgentStream(input({
      priorTurns: [
        { role: "user", text: "hooks about gyms" },
        { role: "assistant", text: "Five are up.", toolRuns: [{ name: "generate_hooks", cards: 5, topic: "gyms", lines: ["Leg day lie"] }] },
      ],
    }), { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    const msgs = stream.mock.calls[0]![0].messages as Msg[];
    expect(msgs.some((m) => m.tool_calls?.[0]?.function?.name === "generate_hooks")).toBe(true);
  });

  it("a turn stopped before the routed run admits nothing and makes no model call", async () => {
    const hooks = makeHooks();
    const bill = billing();
    const stop = new AbortController();
    stop.abort();
    const stream = scripted([[text("never")]]);
    const res = await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [hooks], billing: bill, web: null, signal: stop.signal });
    expect(bill.gate).not.toHaveBeenCalled();
    expect(hooks.run).not.toHaveBeenCalled();
    expect(stream).not.toHaveBeenCalled();
    expect(res).toEqual({ text: "", skillRuns: [], uiBlocks: [], toolCalls: [] });
  });

  it("a turn stopped during the routed run writes, bills and shows nothing, and makes no model call", async () => {
    const stop = new AbortController();
    const hooks: SkillTool = { ...makeHooks(), run: vi.fn(async () => { stop.abort(); return { blocks: [hookBlock], warnings: [] }; }) };
    const bill = billing();
    const persistRun = vi.fn(async () => {});
    const onBlock = vi.fn();
    const stream = scripted([[text("never")]]);
    const res = await runChatAgentStream(input({ onBlock, routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [hooks], billing: bill, persistRun, web: null, signal: stop.signal });
    expect(hooks.run).toHaveBeenCalledTimes(1);
    expect(persistRun).not.toHaveBeenCalled();
    expect(bill.bill).not.toHaveBeenCalled();
    expect(onBlock).not.toHaveBeenCalled();
    expect(stream).not.toHaveBeenCalled();
    expect(res).toEqual({ text: "", skillRuns: [], uiBlocks: [], toolCalls: [{ name: "generate_hooks", ran: false, note: "stopped" }] });
  });

  it("router mode is ignored on a sealed visitor's turn", async () => {
    const stream = scripted([[text("Making it needs a plan.")]]);
    await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [], sealedVisitor: true, web: null });
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("NO content-generation tools");
  });
});
