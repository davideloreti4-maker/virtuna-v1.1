/**
 * chat-agent-loop-web.test.ts — the chat loop's web tools (web-tool.ts, spec 2026-11-30-qwen-unlock-design.md
 * U6). The streamed model and the web runner are the loop's two I/O boundaries and are scripted; the loop's
 * binding, servicing, leash and withdrawal are the real code.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";
import type { WebRunner } from "@/lib/tools/web-tool";

afterEach(() => vi.unstubAllEnvs());

/** A generator: a turn that binds one can make things, so it is not `unbound`. */
const hooks: SkillTool = {
  name: "generate_hooks",
  skillKey: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
};

const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const toolCall = (index: number, id: string, name: string, args: string): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: args } }] } }],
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
  ask: "what do chicken thighs cost at Lidl this week?",
  context: { platform: "tiktok", profileRow: null, audience: null },
  systemPrompt: "sys",
  onToken: vi.fn(),
  onBlock: vi.fn(),
  ...over,
});

const toolNames = (params: Record<string, unknown>) =>
  ((params.tools as { function?: { name?: string } }[] | undefined) ?? []).map((t) => t.function?.name);

/** A lookup that found its answer. Plain, so each test wraps it in its own spy. */
const found: WebRunner = async () => ({ ok: true as const, answer: "€4.49 a kilo this week.\nSources: Lidl offers, lidl.de, 30 Nov 2026" });

describe("runChatAgentStream [web tools]", () => {
  it("runs a web_search call and answers from what it found", async () => {
    const stream = scripted([
      [toolCall(0, "w1", "web_search", '{"question":"price of chicken thighs at Lidl this week"}')],
      [textChunk("Lidl has them at €4.49 a kilo this week.")],
    ]);
    const web = vi.fn(found);

    const res = await runChatAgentStream(input(), { streamComplete: stream, model: "test-model", seed: 1, skills: [], web });

    expect(web).toHaveBeenCalledWith("web_search", { question: "price of chicken thighs at Lidl this week" });
    const second = stream.mock.calls[1]![0] as { messages: { role: string; content?: string }[] };
    expect(second.messages).toContainEqual(expect.objectContaining({ role: "tool", content: expect.stringContaining("€4.49") }));
    expect(res.toolCalls).toContainEqual({ name: "web_search", ran: true });
    expect(res.text).toBe("Lidl has them at €4.49 a kilo this week.");
  });

  it("binds and names the web tools only when there is a runner", async () => {
    const off = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input(), { streamComplete: off, model: "test-model", seed: 1, skills: [], web: null });
    const offParams = off.mock.calls[0]![0];
    expect(toolNames(offParams)).not.toContain("web_search");
    expect(JSON.stringify(offParams.messages)).not.toContain("LIVE WEB");

    const on = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input(), { streamComplete: on, model: "test-model", seed: 1, skills: [], web: found });
    const onParams = on.mock.calls[0]![0];
    expect(toolNames(onParams)).toEqual(expect.arrayContaining(["web_search", "read_page"]));
    expect(JSON.stringify(onParams.messages)).toContain("LIVE WEB");
  });

  it("makes at most two lookups a turn, then withdraws the tools", async () => {
    const stream = scripted([
      [
        toolCall(0, "w1", "web_search", '{"question":"a"}'),
        toolCall(1, "w2", "web_search", '{"question":"b"}'),
        toolCall(2, "w3", "read_page", '{"url":"https://example.com"}'),
      ],
      [textChunk("Here is what I found.")],
    ]);
    const web = vi.fn(found);

    const res = await runChatAgentStream(input(), { streamComplete: stream, model: "test-model", seed: 1, skills: [], web });

    expect(web).toHaveBeenCalledTimes(2);
    expect(res.toolCalls).toContainEqual({ name: "read_page", ran: false, note: "web limit reached" });
    expect(toolNames(stream.mock.calls[1]![0])).not.toContain("web_search");
  });

  it("starts a new paragraph when the answer comes in a later round than the 'checking' line", async () => {
    // Live 2026-11-30: "…before I give you anything.Two live signals…" — the rounds ran together.
    const stream = scripted([
      [textChunk("Checking this week's prices."), toolCall(0, "w1", "web_search", '{"question":"chicken thighs Lidl"}')],
      [textChunk("Lidl has them at €4.49 a kilo.")],
    ]);
    const onToken = vi.fn();

    const res = await runChatAgentStream(input({ onToken }), { streamComplete: stream, model: "test-model", seed: 1, skills: [], web: vi.fn(found) });

    const expected = "Checking this week's prices.\n\nLidl has them at €4.49 a kilo.";
    expect(res.text).toBe(expected);
    expect(onToken.mock.calls.map(([d]) => d).join("")).toBe(expected);
  });

  it("adds no break when the earlier round already ended on one", async () => {
    const stream = scripted([
      [textChunk("Checking.\n"), toolCall(0, "w1", "web_search", '{"question":"q"}')],
      [textChunk("Found it.")],
    ]);

    const res = await runChatAgentStream(input(), { streamComplete: stream, model: "test-model", seed: 1, skills: [], web: vi.fn(found) });

    expect(res.text).toBe("Checking.\nFound it.");
  });
});

// No `web` passed: what the route gets. (The model fallback itself is a lazy `require` of client.ts that
// vitest cannot resolve, so these pass the model the route would land on.)
describe("runChatAgentStream [production defaults]", () => {
  const firstParams = async (over: { skills: SkillTool[]; composedCards: boolean; model?: string }) => {
    const stream = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input({ composedCards: over.composedCards }), { streamComplete: stream, model: over.model ?? "qwen4-max", seed: 1, skills: over.skills });
    return stream.mock.calls[0]![0];
  };

  it("a turn that can make things gets the web tools, with thinking sent off", async () => {
    const params = await firstParams({ skills: [hooks], composedCards: true });
    expect(params.enable_thinking).toBe(false);
    expect(params).not.toHaveProperty("thinking_budget");
    expect(toolNames(params)).toEqual(expect.arrayContaining(["web_search", "read_page"]));
  });

  it("caps thinking at 1500 on qwen4-max when CHAT_THINKING=true turns it back on, and only there", async () => {
    vi.stubEnv("CHAT_THINKING", "true");
    try {
      const on = await firstParams({ skills: [hooks], composedCards: true });
      expect(on.enable_thinking).toBe(true);
      expect(on.thinking_budget).toBe(1500);
      expect(await firstParams({ skills: [hooks], composedCards: true, model: "qwen3.7-flash" })).not.toHaveProperty("thinking_budget");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("a turn that can only refuse never gets the web", async () => {
    const params = await firstParams({ skills: [], composedCards: true, model: "qwen3.7-flash" });
    expect(toolNames(params)).not.toContain("web_search");
  });

  it("the off-switch takes the web tools away", async () => {
    vi.stubEnv("QWEN_CREATIVE_TOOLS", "hooks,script,ideas,remix");
    const params = await firstParams({ skills: [hooks], composedCards: true, model: "qwen3.7-flash" });
    expect(toolNames(params)).not.toContain("web_search");
    expect(JSON.stringify(params.messages)).not.toContain("LIVE WEB");
  });
});
