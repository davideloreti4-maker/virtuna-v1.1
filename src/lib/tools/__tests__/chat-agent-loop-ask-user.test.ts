/**
 * ask_user in the loop (Part 2, spec §4): under the router the chat model may show ONE question panel a turn. The
 * loop validates its arguments, emits an `ask-user` block, and ends the turn; a past panel and the creator's answer
 * replay as the tool call and its result. The streamed model is the I/O boundary and is scripted.
 */
import { describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";
import { validateBlock } from "@/lib/tools/block-registry";

const modelArgs = JSON.stringify({ questions: [{ question: "Which platform is this for?", header: "Platform", multi: false,
  options: [{ label: "TikTok", description: "Vertical, sound on." }, { label: "Instagram", description: "Reels." }] }] });

const makeHooks = (): SkillTool => ({
  name: "generate_hooks",
  skillKey: "hooks",
  billable: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
});
const text = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const call = (id: string, name: string, args: string, index = 0): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: args } }] } }],
});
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
  ask: "plan my week of posts", context: { platform: "tiktok", profileRow: null, audience: null },
  systemPrompt: "sys", onToken: vi.fn(), onBlock: vi.fn(), routerMode: true, ...over,
});
const deps = (stream: StreamingChatComplete) => ({ streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
type Msg = { role?: string; content?: string | null; tool_call_id?: string; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }> };
const names = (p: Record<string, unknown>) => ((p.tools as { function?: { name?: string } }[]) ?? []).map((t) => t.function?.name);
const toolResults = (msgs: Msg[]) => msgs.filter((m) => m.role === "tool");

describe("runChatAgentStream: ask_user", () => {
  it("shows one ask-user panel with the call's id, saves it, and ends the turn", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[text("Quick question first."), call("call_9", "ask_user", modelArgs)], [text("never")]]);
    const res = await runChatAgentStream(input({ onBlock }), deps(stream));
    expect(stream).toHaveBeenCalledTimes(1);
    expect(onBlock).toHaveBeenCalledTimes(1);
    const block = onBlock.mock.calls[0]![0];
    expect(block).toMatchObject({
      type: "ask-user",
      props: { origin: "model", toolCallId: "call_9", questions: [{ question: "Which platform is this for?", header: "Platform" }] },
    });
    expect(validateBlock(block).ok).toBe(true);
    expect(res.uiBlocks).toEqual([block]);
    expect(res.text).toBe("Quick question first.");
    expect(res.toolCalls).toEqual([{ name: "ask_user", ran: true }]);
  });

  it("an invalid panel gets the error as its tool result and the next round runs", async () => {
    const onBlock = vi.fn();
    const bad = JSON.stringify({ questions: [{ question: "Pick one", header: "Platform", multi: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] }] });
    const stream = scripted([[call("c1", "ask_user", bad)], [text("Which platform is it for, TikTok or Instagram?")]]);
    const res = await runChatAgentStream(input({ onBlock }), deps(stream));
    expect(stream).toHaveBeenCalledTimes(2);
    expect(onBlock).not.toHaveBeenCalled();
    const msgs = stream.mock.calls[1]![0].messages as Msg[];
    const result = toolResults(msgs).find((m) => m.tool_call_id === "c1")!;
    expect(JSON.parse(result.content!)).toMatchObject({ error: 'question 1 must be a full question ending with "?"', note: expect.stringContaining("once more") });
    expect(res.toolCalls).toEqual([{ name: "ask_user", ran: false, note: "invalid" }]);
    expect(res.text).toBe("Which platform is it for, TikTok or Instagram?");
  });

  it("a second invalid panel is told to ask in words", async () => {
    const bad = JSON.stringify({ questions: [] });
    const stream = scripted([[call("c1", "ask_user", bad)], [call("c2", "ask_user", bad)], [text("Which platform?")]]);
    await runChatAgentStream(input(), deps(stream));
    const msgs = stream.mock.calls[2]![0].messages as Msg[];
    expect(JSON.parse(toolResults(msgs).find((m) => m.tool_call_id === "c2")!.content!).note).toMatch(/do not call ask_user again/);
  });

  it("a second panel in the same round is refused: one panel per turn", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[call("c1", "ask_user", modelArgs, 0), call("c2", "ask_user", modelArgs, 1)], [text("never")]]);
    const res = await runChatAgentStream(input({ onBlock }), deps(stream));
    expect(stream).toHaveBeenCalledTimes(1);
    expect(onBlock).toHaveBeenCalledTimes(1);
    expect(res.uiBlocks).toHaveLength(1);
    expect(res.toolCalls).toEqual([{ name: "ask_user", ran: true }, { name: "ask_user", ran: false, note: "second panel" }]);
  });

  it("nothing else the round called runs once the panel is up: a paid read is refused, not gated", async () => {
    const onBlock = vi.fn();
    const read: SkillTool = {
      name: "read_concept", skillKey: "read", billable: "read", primaryArg: "draft",
      schema: { type: "function", function: { name: "read_concept", parameters: { type: "object", properties: {} } } },
      run: vi.fn(async () => ({ blocks: [], warnings: [] })),
    };
    const bill = billing();
    const stream = scripted([[call("c1", "ask_user", modelArgs, 0), call("c2", "read_concept", JSON.stringify({ draft: "a concept" }), 1)], [text("never")]]);
    const res = await runChatAgentStream(input({ onBlock }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks(), read], billing: bill, web: null });
    expect(stream).toHaveBeenCalledTimes(1);
    expect(read.run).not.toHaveBeenCalled();
    expect(bill.gate).not.toHaveBeenCalled();
    expect(onBlock).toHaveBeenCalledTimes(1);
    expect(res.uiBlocks).toHaveLength(1);
    // The request's message list is the loop's own, so it holds what was pushed after the round: one result per call.
    const results = toolResults(stream.mock.calls[0]![0].messages as Msg[]);
    expect(results.map((m) => m.tool_call_id)).toEqual(["c1", "c2"]);
    expect(JSON.parse(results[1]!.content!)).toEqual({ error: "the question panel is on screen; nothing else runs this turn" });
    expect(res.toolCalls).toEqual([{ name: "ask_user", ran: true }, { name: "read_concept", ran: false, note: "after ask_user" }]);
  });

  it("is offered with its directive under the router only", async () => {
    const on = scripted([[text("ok")]]);
    await runChatAgentStream(input(), deps(on));
    expect(names(on.mock.calls[0]![0])).toContain("ask_user");
    expect(JSON.stringify(on.mock.calls[0]![0].messages)).toContain("ASKING BACK");

    const off = scripted([[text("ok")]]);
    await runChatAgentStream(input({ routerMode: false }), deps(off));
    expect(names(off.mock.calls[0]![0])).not.toContain("ask_user");
    expect(JSON.stringify(off.mock.calls[0]![0].messages)).not.toContain("ASKING BACK");
  });

  it("a call to ask_user when the router is off shows nothing", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[call("c1", "ask_user", modelArgs)], [text("ok")]]);
    const res = await runChatAgentStream(input({ onBlock, routerMode: false }), deps(stream));
    expect(onBlock).not.toHaveBeenCalled();
    expect(res.uiBlocks).toEqual([]);
  });

  it("a past panel and its answer replay as the ask_user call and its result", async () => {
    const questions = JSON.parse(modelArgs).questions;
    const stream = scripted([[text("TikTok it is.")]]);
    await runChatAgentStream(input({
      ask: "TikTok",
      priorTurns: [
        { role: "user", text: "plan my week" },
        { role: "assistant", text: "Quick question first.", askUser: { toolCallId: "c1", questions, answer: [{ question: "Which platform is this for?", picked: ["TikTok"] }] } },
      ],
    }), deps(stream));
    const msgs = stream.mock.calls[0]![0].messages as Msg[];
    const at = msgs.findIndex((m) => m.tool_calls?.[0]?.function?.name === "ask_user");
    expect(at).toBeGreaterThan(0);
    expect(msgs[at]).toMatchObject({ role: "assistant", content: "Quick question first.", tool_calls: [{ id: "c1" }] });
    expect(JSON.parse(msgs[at]!.tool_calls![0]!.function!.arguments!)).toEqual({ questions });
    expect(msgs[at + 1]).toMatchObject({ role: "tool", tool_call_id: "c1" });
    expect(msgs[at + 1]!.content).toContain('"answered":true');
    expect(msgs[at + 1]!.content).toContain("TikTok");
    // The creator's message follows the result: the ask is the last thing the turn did.
    expect(msgs[at + 2]).toMatchObject({ role: "user", content: "TikTok" });
  });

  it("an unanswered past panel replays as answered: false", async () => {
    const questions = JSON.parse(modelArgs).questions;
    const stream = scripted([[text("ok")]]);
    await runChatAgentStream(input({
      priorTurns: [{ role: "assistant", text: "", askUser: { toolCallId: "c1", questions, answer: null } }],
    }), deps(stream));
    const msgs = stream.mock.calls[0]![0].messages as Msg[];
    const at = msgs.findIndex((m) => m.tool_calls?.[0]?.function?.name === "ask_user");
    expect(msgs[at]!.content).toBeNull();
    expect(msgs[at + 1]!.content).toContain('"answered":false');
  });

  it("a turn that ran a skill and then asked replays the run first, the ask last", async () => {
    const questions = JSON.parse(modelArgs).questions;
    const stream = scripted([[text("ok")]]);
    await runChatAgentStream(input({
      priorTurns: [{
        role: "assistant", text: "Five are up. Which one is for TikTok?",
        toolRuns: [{ name: "generate_hooks", cards: 5, topic: "gyms" }],
        askUser: { toolCallId: "c1", questions, answer: null },
      }],
    }), deps(stream));
    const msgs = stream.mock.calls[0]![0].messages as Msg[];
    const run = msgs.findIndex((m) => m.tool_calls?.[0]?.function?.name === "generate_hooks");
    const ask = msgs.findIndex((m) => m.tool_calls?.[0]?.function?.name === "ask_user");
    expect(run).toBeGreaterThan(0);
    expect(ask).toBe(run + 2);
    expect(msgs[ask]!.content).toBe("Five are up. Which one is for TikTok?");
    // The turn's text rides the ask, once.
    expect(msgs.filter((m) => m.content === "Five are up. Which one is for TikTok?")).toHaveLength(1);
  });
});
