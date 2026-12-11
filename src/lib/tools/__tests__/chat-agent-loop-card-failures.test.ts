/**
 * A comparison answer no longer loses a minute to failed cards (Task 17). Measured: a comparison ask in router mode
 * spent two ~30 s rounds on `emit_card` calls that failed, then answered in prose. Under the router the bound
 * `emit_card` offers no app recipe (the app makes ideas, hooks and scripts), an app recipe that is called anyway ends
 * emit_card for the turn, and two failures of any kind withdraw it from the later rounds. Every failed call carries a
 * short class code (`kind`) for the route's `chat card` log. With the router off every request byte stays as on main.
 * Real loop; the model's stream is the only thing scripted.
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";
import { EMIT_CARD_TOOL } from "@/lib/tools/emit-card-tool";

const makeHooks = (): SkillTool => ({
  name: "generate_hooks",
  skillKey: "hooks",
  billable: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
});
const text = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
/** A call whose arguments arrive as the exact string given (so a malformed one can be scripted). */
const rawCall = (name: string, args: string, id = "c1", index = 0): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: args } }] } }],
});
const call = (name: string, args: unknown, id = "c1", index = 0) => rawCall(name, JSON.stringify(args), id, index);
/** The scripted model. `seen` holds each request as it was sent (the loop keeps appending to its `messages`). */
function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  const seen: Array<Record<string, unknown>> = [];
  const fn = vi.fn(async (p: Record<string, unknown>) => {
    seen.push(JSON.parse(JSON.stringify(p)) as Record<string, unknown>);
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  });
  return Object.assign(fn as typeof fn & StreamingChatComplete, { seen });
}
const billing = () => ({ gate: vi.fn(async () => ({ allowed: true, tier: null })), bill: vi.fn(async () => {}) });
const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
  ask: "a face or a caption first?",
  context: { platform: "tiktok", profileRow: null, audience: null },
  systemPrompt: "sys",
  onToken: vi.fn(),
  onBlock: vi.fn(),
  routerMode: true,
  composedCards: true,
  ...over,
});
const deps = (stream: StreamingChatComplete) => ({ streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
type Msg = { role?: string; content?: string | null; tool_call_id?: string };
type Tool = { function: { name: string; description: string; parameters: { properties: { cards: { maxItems: number; items: { properties: { recipe: { enum: string[] } } } } } } } };
const toolsAt = (stream: ReturnType<typeof scripted>, i: number) => (stream.seen[i]!.tools as Tool[]) ?? [];
const namesAt = (stream: ReturnType<typeof scripted>, i: number) => toolsAt(stream, i).map((t) => t.function.name);
const toolResultAt = (stream: ReturnType<typeof scripted>, i: number, id = "c1") =>
  JSON.parse((stream.seen[i]!.messages as Msg[]).filter((m) => m.role === "tool" && m.tool_call_id === id).at(-1)!.content!) as {
    error?: string;
    note?: string;
  };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

// Invented cards, one per shape a test needs.
const COMPARISON = {
  recipe: "comparison",
  deliverable: { kind: "claim", text: "Faces hold, text stops" },
  body: [{ kind: "comparison", columns: [{ title: "Face", points: ["Holds"] }, { title: "Text", points: ["Stops"] }] }],
};
/** A comparison card that breaks its recipe: the required `comparison` slot is missing. */
const BAD_COMPARISON = { recipe: "comparison", deliverable: { kind: "claim", text: "Faces hold" }, body: [{ kind: "note", text: "Try both." }] };
const HOOK_SET = { recipe: "hook-set", deliverable: { kind: "line", text: "I quit sugar for a week." }, body: [{ kind: "note", text: "Say it fast." }] };
/** A hook-set that also fails validation (`beats` is not legal in hook-set, the deliverable kind is wrong). */
const BAD_HOOK_SET = { recipe: "hook-set", deliverable: { kind: "claim", text: "x" }, body: [{ kind: "beats", items: [] }] };

describe("emit_card under the router (Task 17)", () => {
  it("router mode binds main's emit_card, every recipe offered, the same bytes as router off", async () => {
    // A router variant without the app's recipes ran away more often (measured 2026-12-11); the loop refuses those
    // recipes when called instead (below).
    const on = scripted([[text("Faces hold.")]]);
    await runChatAgentStream(input(), deps(on));
    const off = scripted([[text("Faces hold.")]]);
    await runChatAgentStream(input({ routerMode: false }), deps(off));
    const tool = toolsAt(on, 0).find((t) => t.function.name === "emit_card")!;
    expect(tool).toEqual(JSON.parse(JSON.stringify(EMIT_CARD_TOOL)));
    expect(JSON.stringify(tool)).toBe(JSON.stringify(toolsAt(off, 0).find((t) => t.function.name === "emit_card")));
    expect(tool.function.parameters.properties.cards.items.properties.recipe.enum).toEqual([
      "hook-set", "format-set", "angle-set", "idea-set", "script", "comparison", "teardown", "brief",
    ]);
  });

  it("router off: the turn's tools are byte-identical to main's (pinned)", async () => {
    // Pinned against main b09061aa8: the tools a router-off composed + grounded turn sends. A deliberate change to
    // request_input, revise_remix, search_corpus or emit_card updates this hash in the same commit.
    const stream = scripted([[text("ok")]]);
    await runChatAgentStream(input({ ask: "a or b?", routerMode: false, grounding: true }), deps(stream));
    expect(namesAt(stream, 0)).toEqual(["generate_hooks", "request_input", "revise_remix", "search_corpus", "emit_card"]);
    expect(sha(JSON.stringify(stream.seen[0]!.tools))).toBe("4e4ca2ee7c8b989e7c4bf828a9dc57a57670f1b97e3e1ba40bc0702e988014a5");
  });

  it.each([
    ["a valid", HOOK_SET],
    ["an invalid", BAD_HOOK_SET],
  ])("%s app-recipe card gets the app refusal, ends emit_card for the turn, and the prose answer streams", async (_, card) => {
    const onToken = vi.fn();
    const onBlock = vi.fn();
    const stream = scripted([[call("emit_card", { cards: [card] })], [text("The buttons under this answer make hooks.")]]);
    const res = await runChatAgentStream(input({ onToken, onBlock }), deps(stream));
    expect(onBlock).not.toHaveBeenCalled();
    const result = toolResultAt(stream, 1);
    expect(result.error).toContain("the app makes ideas, hooks and scripts");
    expect(result.note).toContain("do not call emit_card again this turn");
    expect(result.note).toContain("answer the creator in prose");
    expect(JSON.stringify(result)).not.toContain("fix exactly that");
    expect(namesAt(stream, 0)).toContain("emit_card");
    expect(namesAt(stream, 1)).not.toContain("emit_card");
    expect(res.toolCalls).toEqual([{ name: "emit_card", ran: false, note: "router: hook-set not offered", kind: "app-recipe" }]);
    expect(res.text).toBe("The buttons under this answer make hooks.");
  });

  it("two failed emit_card calls: the second says do not call again, round 3's tools lack emit_card, and the prose answer streams", async () => {
    const onToken = vi.fn();
    const stream = scripted([
      [call("emit_card", { cards: [BAD_COMPARISON] })],
      [call("emit_card", { cards: [BAD_COMPARISON] })],
      [text("Faces hold, text stops the scroll.")],
    ]);
    const res = await runChatAgentStream(input({ onToken }), deps(stream));
    expect(stream).toHaveBeenCalledTimes(3);
    expect(toolResultAt(stream, 1).note).toContain("one retry");
    expect(namesAt(stream, 1)).toContain("emit_card");
    expect(toolResultAt(stream, 2).note).toContain("do not call emit_card again this turn");
    expect(namesAt(stream, 2)).not.toContain("emit_card");
    expect(onToken.mock.calls.map((c) => c[0]).join("")).toBe("Faces hold, text stops the scroll.");
    expect(res.toolCalls.map((t) => [t.name, t.ran, t.kind])).toEqual([
      ["emit_card", false, "invalid"],
      ["emit_card", false, "invalid"],
    ]);
  });

  it("router off: two failed calls keep emit_card offered in round 3, as today", async () => {
    const stream = scripted([
      [call("emit_card", { cards: [BAD_COMPARISON] })],
      [call("emit_card", { cards: [BAD_COMPARISON] })],
      [text("Faces hold.")],
    ]);
    await runChatAgentStream(input({ routerMode: false }), deps(stream));
    expect(namesAt(stream, 2)).toContain("emit_card");
    expect(toolResultAt(stream, 2).note).toBe("do not call emit_card again this turn — answer the creator directly in prose instead");
  });

  it("router off: a hook-set card still renders (no app refusal)", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[call("emit_card", { cards: [HOOK_SET] })], [text("Here.")]]);
    const res = await runChatAgentStream(input({ onBlock, routerMode: false }), deps(stream));
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ type: "composed-card" }));
    expect(res.toolCalls).toEqual([{ name: "emit_card", ran: true }]);
  });

  it("one failure then a good card: the card renders and the turn keeps emit_card until then", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[call("emit_card", { cards: [BAD_COMPARISON] })], [call("emit_card", { cards: [COMPARISON] })], [text("Faces.")]]);
    const res = await runChatAgentStream(input({ onBlock }), deps(stream));
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ type: "composed-card" }));
    expect(res.toolCalls).toEqual([
      { name: "emit_card", ran: false, note: expect.any(String), kind: "invalid" },
      { name: "emit_card", ran: true },
    ]);
  });
});

describe("emit_card failure classes on the toolCall (Task 17, Part D)", () => {
  const kindOf = async (args: string, finish?: string) => {
    const chunk = rawCall("emit_card", args);
    if (finish) (chunk.choices![0] as { finish_reason?: string }).finish_reason = finish;
    const stream = scripted([[chunk], [text("ok")]]);
    const res = await runChatAgentStream(input(), deps(stream));
    return res.toolCalls[0]!.kind;
  };

  it("classifies each failure shape", async () => {
    expect(await kindOf('{"cards": [{"recipe" "comparison"}]}')).toBe("args-unparseable");
    expect(await kindOf('{"cards": [{"recipe": "comparison",', "length")).toBe("truncated");
    expect(await kindOf(JSON.stringify({ cards: '[{"recipe": "comparison", "deliverable": {"kind": "claim" "text": "x"}}]' }))).toBe("string-unparseable");
    expect(await kindOf(JSON.stringify({ cards: [] }))).toBe("missing-cards");
    expect(await kindOf(JSON.stringify({}))).toBe("missing-cards");
    expect(await kindOf(JSON.stringify({ cards: [BAD_COMPARISON] }))).toBe("invalid");
    expect(await kindOf(JSON.stringify({ cards: [HOOK_SET] }))).toBe("app-recipe");
  });

  it("a card that renders carries no kind", async () => {
    expect(await kindOf(JSON.stringify({ cards: [COMPARISON] }))).toBeUndefined();
  });
});

/**
 * The composing cap (rulings 2026-12-11): a card call that runs away ends at `max_tokens`, measured at ~34 s with 4000
 * and no card. In router mode with reasoning off a composing turn is capped at 2500 (room for a 6-card set, measured
 * at about 320 tokens a card). Reasoning on (it draws on the same budget) or the router off: 4000, as before.
 */
describe("the composing cap (Task 17 fix)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const caps = async (over: Partial<ChatAgentStreamInput>) => {
    const stream = scripted([[call("emit_card", { cards: [BAD_COMPARISON] })], [text("Faces hold.")]]);
    await runChatAgentStream(input(over), deps(stream));
    return stream.seen.map((p) => p.max_tokens);
  };

  it("router mode, thinking off, composing: 2500 on every round", async () => {
    vi.stubEnv("CHAT_THINKING", "");
    expect(await caps({})).toEqual([2500, 2500]);
  });

  it("router off: 4000, as before", async () => {
    vi.stubEnv("CHAT_THINKING", "");
    expect(await caps({ routerMode: false })).toEqual([4000, 4000]);
  });

  it("router mode with thinking on: 4000, as before", async () => {
    vi.stubEnv("CHAT_THINKING", "true");
    expect(await caps({})).toEqual([4000, 4000]);
  });

  it("a truncated call still gets its one retry under the lower cap", async () => {
    vi.stubEnv("CHAT_THINKING", "");
    const cut = rawCall("emit_card", '{"cards": {"cards": ');
    (cut.choices![0] as { finish_reason?: string }).finish_reason = "length";
    const onBlock = vi.fn();
    const stream = scripted([[cut], [call("emit_card", { cards: [COMPARISON] })], [text("Faces.")]]);
    const res = await runChatAgentStream(input({ onBlock }), deps(stream));
    expect(toolResultAt(stream, 1).note).toContain("one retry");
    expect(namesAt(stream, 1)).toContain("emit_card");
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ type: "composed-card" }));
    expect(res.toolCalls.map((t) => t.kind)).toEqual(["truncated", undefined]);
  });
});
