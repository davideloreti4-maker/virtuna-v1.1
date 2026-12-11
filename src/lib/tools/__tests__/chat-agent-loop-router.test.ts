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
const toolCall = (name: string, args: unknown): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name, arguments: JSON.stringify(args) } }] } }],
});
/** One valid card per recipe (composed-card-schema.ts RECIPES), so a refusal is the router's, never a validation error. */
const CARDS = {
  "hook-set": { recipe: "hook-set", deliverable: { kind: "line", text: "I tried meal prep for 30 days." }, body: [{ kind: "note", text: "Say it fast." }] },
  "idea-set": {
    recipe: "idea-set", deliverable: { kind: "claim", text: "A week of cheap dinners" },
    body: [{ kind: "beats", items: [{ label: "Open", text: "The receipt." }, { label: "Close", text: "The total." }] }],
  },
  script: {
    recipe: "script", deliverable: { kind: "claim", text: "Meal prep in one take" },
    body: [{ kind: "script_timeline", lines: [{ t: "0-3s", text: "Thirty days." }, { t: "3-9s", text: "Here is the list." }] }],
  },
  comparison: {
    recipe: "comparison", deliverable: { kind: "claim", text: "Reels reach, carousels keep" },
    body: [{ kind: "comparison", columns: [{ title: "Reels", points: ["Reach"] }, { title: "Carousels", points: ["Saves"] }] }],
  },
} as const;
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
type Msg = { role?: string; content?: string | null; tool_call_id?: string; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }> };
const names = (p: Record<string, unknown>) => ((p.tools as { function?: { name?: string } }[]) ?? []).map((t) => t.function?.name);

describe("runChatAgentStream [router mode]", () => {
  it("offers no generator, keeps analysis skills and request_input, never pins", async () => {
    // A chip's pin and the prose-call pin both name a bound generator; under the router neither may reach tool_choice.
    const stream = scripted([[text('generate_hooks(topic="meal prep")')], [text("Sure.")]]);
    await runChatAgentStream(input({ forceSkill: "hooks", proseCallPin: "hooks" }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks(), read], billing: billing(), web: null });
    expect(stream).toHaveBeenCalledTimes(1);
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

  // Task 13: the answer is drawn under the cards, so the closing round writes only the answer.
  const routedNote = (stream: ReturnType<typeof scripted>) => {
    const msgs = stream.mock.calls[0]![0].messages as Msg[];
    return JSON.parse(msgs.find((m) => m.role === "tool" && m.tool_call_id === ROUTED_CALL_ID)!.content!).note as string;
  };
  const systemOf = (stream: ReturnType<typeof scripted>) => (stream.mock.calls[0]![0].messages as Msg[])[0]!.content ?? "";
  const ANSWER_RULE = "your reply is only the answer to that question";

  it("also_answer: the note asks only for the answer, in at most three sentences, and nothing about the cards", async () => {
    const stream = scripted([[text("Post four or five times a week.")]]);
    await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: true } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    const note = routedNote(stream);
    expect(note).toContain("also asks a question");
    expect(note).toContain("at most three sentences");
    expect(note).toContain("nothing about the cards");
    expect(note).not.toContain("closing line");
    expect(note).not.toContain("Name the strongest");
    expect(note).not.toContain("one short line about the cards");
    // The directive's general "add ONE short line" after a run gives way to it, in router mode only.
    expect(systemOf(stream)).toContain(ANSWER_RULE);
  });

  it("a plain routed run keeps the closing-line note", async () => {
    const stream = scripted([[text("The meal prep one opens strongest.")]]);
    await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    const note = routedNote(stream);
    expect(note).toContain("ONE short closing line");
    expect(note).not.toContain("also asks a question");
  });

  it("with the router off the directive has no side-answer rule", async () => {
    const stream = scripted([[text("Sure.")]]);
    await runChatAgentStream(input({ routerMode: false }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(systemOf(stream)).not.toContain(ANSWER_RULE);
  });

  // Task 13 fix round 1: a side answer is drawn under the cards, so what is stored must be what streamed. Each
  // round is cut at the cap live, but the dash pass runs after the cut and rounds add up: neither may drop it.
  const sideAnswerRun = async (rounds: StreamChunk[][], alsoAnswer = true) => {
    const onToken = vi.fn();
    const res = await runChatAgentStream(
      input({ onToken, routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer } }),
      { streamComplete: scripted(rounds), model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null },
    );
    return { res, streamed: onToken.mock.calls.map((c) => c[0] as string).join("") };
  };
  // "3–5" reads "3 to 5" once the dash pass has run: each sentence grows by three characters.
  const RANGES = Array.from({ length: 40 }, () => "Post 3–5 times a week.").join(" ");

  it("a side answer cut at the cap that the dash pass lengthens is stored as it streamed", async () => {
    const { res, streamed } = await sideAnswerRun([[text(RANGES)]]);
    expect(streamed.length).toBeGreaterThan(900);
    expect(res.text).toBe(streamed);
  });

  it("a side answer written over two rounds after the cards, longer than the cap together, is stored as it streamed", async () => {
    const first = "Post three to five times a week. ".repeat(15).trim();
    const second = "Keep the same days so your audience knows when to look. ".repeat(9).trim();
    const { res, streamed } = await sideAnswerRun([[text(first), toolCall("generate_hooks", { topic: "x" })], [text(second)]]);
    expect(first.length).toBeLessThan(900);
    expect(second.length).toBeLessThan(900);
    expect(streamed.length).toBeGreaterThan(900);
    expect(res.text).toBe(streamed);
  });

  it("a plain routed run's closing line over the cap is still dropped whole (unchanged)", async () => {
    const { res, streamed } = await sideAnswerRun([[text("a".repeat(400)), toolCall("generate_hooks", { topic: "x" })], [text("b".repeat(400))]], false);
    expect(streamed.length).toBeGreaterThan(600);
    expect(res.text).toBe("");
  });

  it("a routed field shows the prefilled input-request and the model writes one line", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[text("Paste it in the field.")]]);
    const res = await runChatAgentStream(
      input({ onBlock, routed: { kind: "field", action: "remix", prefill: "https://www.tiktok.com/@a/video/7000000000000000000" } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({
      type: "input-request",
      props: expect.objectContaining({ action: "remix", prefill: "https://www.tiktok.com/@a/video/7000000000000000000" }),
    }));
    expect(res.uiBlocks).toHaveLength(1);
    // The synthesized request_input call and its route_1 result, in that order, like a model call's pair.
    const msgs = stream.mock.calls[0]![0].messages as Msg[];
    const at = msgs.findIndex((m) => m.tool_calls?.[0]?.id === ROUTED_CALL_ID);
    expect(msgs[at]!.tool_calls![0]!.function).toMatchObject({ name: "request_input" });
    expect(JSON.parse(msgs[at]!.tool_calls![0]!.function!.arguments!)).toEqual({ action: "remix", value: "https://www.tiktok.com/@a/video/7000000000000000000" });
    expect(msgs[at + 1]).toMatchObject({ role: "tool", tool_call_id: ROUTED_CALL_ID });
    expect(msgs[at + 1]!.content).toContain("input field");
  });

  it("a router panel ends the turn with its block and no model call", async () => {
    const block = { type: "ask-user", props: { askId: "00000000-0000-4000-8000-000000000001" } };
    const onBlock = vi.fn();
    const stream = scripted([[text("never")]]);
    const res = await runChatAgentStream(input({ onBlock, routed: { kind: "ask", block } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(onBlock).toHaveBeenCalledTimes(1);
    expect(onBlock).toHaveBeenCalledWith(block);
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

  it("a generator the model calls on its own runs nothing: no gate, no run, and the next round reads the refusal", async () => {
    const hooks = makeHooks();
    const bill = billing();
    const onBlock = vi.fn();
    const stream = scripted([[toolCall("generate_hooks", { topic: "meal prep" })], [text("The buttons under this answer make them.")]]);
    const res = await runChatAgentStream(input({ onBlock }),
      { streamComplete: stream, model: "m", seed: 1, skills: [hooks], billing: bill, web: null });
    expect(bill.gate).not.toHaveBeenCalled();
    expect(hooks.run).not.toHaveBeenCalled();
    expect(onBlock).not.toHaveBeenCalled();
    expect(stream).toHaveBeenCalledTimes(2);
    const round2 = stream.mock.calls[1]![0].messages as Msg[];
    const refusal = round2.find((m) => m.role === "tool" && m.tool_call_id === "c1")!;
    expect(refusal.content).toContain("the app makes ideas, hooks and scripts; this tool cannot be called");
    expect(res.toolCalls).toEqual([{ name: "generate_hooks", ran: false, note: "router: not offered" }]);
    expect(res.skillRuns).toEqual([]);
  });

  it.each(["hook-set", "idea-set", "script"] as const)("a composed %s card renders nothing under the router", async (recipe) => {
    const onBlock = vi.fn();
    const stream = scripted([[toolCall("emit_card", { cards: [CARDS[recipe]] })], [text("The buttons under this answer make them.")]]);
    const res = await runChatAgentStream(input({ onBlock, composedCards: true }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(onBlock).not.toHaveBeenCalled();
    expect(res.uiBlocks).toEqual([]);
    expect(res.toolCalls).toEqual([{ name: "emit_card", ran: false, note: `router: ${recipe} not offered`, kind: "app-recipe" }]);
    const round2 = stream.mock.calls[1]![0].messages as Msg[];
    const refusal = JSON.parse(round2.find((m) => m.role === "tool")!.content!) as { error: string; note: string };
    expect(refusal.error).toBe("the app makes ideas, hooks and scripts");
    expect(refusal.note).toContain("do not call emit_card again this turn");
    expect(names(stream.mock.calls[1]![0])).not.toContain("emit_card");
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("This never makes ideas, hooks or scripts: the app makes those.");
  });

  it("another recipe still renders under the router", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[toolCall("emit_card", { cards: [CARDS.comparison] })], [text("Reels for reach.")]]);
    const res = await runChatAgentStream(input({ onBlock, composedCards: true }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ type: "composed-card", props: expect.objectContaining({ recipe: "comparison" }) }));
    expect(res.uiBlocks).toHaveLength(1);
    expect(res.toolCalls).toEqual([{ name: "emit_card", ran: true }]);
  });

  it("with the router off a composed hook-set still renders and the compose line is unchanged", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[toolCall("emit_card", { cards: [CARDS["hook-set"]] })], [text("Here.")]]);
    const res = await runChatAgentStream(input({ onBlock, composedCards: true, routerMode: false }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ type: "composed-card", props: expect.objectContaining({ recipe: "hook-set" }) }));
    expect(res.uiBlocks).toHaveLength(1);
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).not.toContain("the app makes those");
  });

  it("router mode is ignored on a sealed visitor's turn", async () => {
    const stream = scripted([[text("Making it needs a plan.")]]);
    await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [], sealedVisitor: true, web: null });
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("NO content-generation tools");
  });
});
