/**
 * ideas-one-run-per-ask.test.ts — "Give me 5 video ideas…" through the chat door, end to end.
 *
 * Production, 2026-12-08 (thread 001cb271…): the creator asked for 5 ideas, one ideas run made 4,
 * and the chat model called generate_ideas a SECOND time to make up the fifth: two billed runs,
 * 8 cards. Every ideas run in production had made exactly 4 cards whatever was asked, because the
 * tool had no `count` slot and the runner no count input.
 *
 * The real loop, the real registry entry and the real ideas runner and assembler. The stand-ins are
 * the two network clients (the chat model's stream, the ideas writer's completion) and the till,
 * which records what it was asked to charge.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen3.7-plus",
  QWEN_FAST_MODEL: "qwen3.6-flash",
}));

import { getQwenClient } from "@/lib/engine/qwen/client";
import { runChatAgentStream, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import { SKILL_TOOLS } from "@/lib/tools/skill-dispatch";

const ideasTool = SKILL_TOOLS.find((s) => s.name === "generate_ideas")!;

/** The ideas writer: answers with `n` ideas whatever it is asked, and keeps each request. */
function writerAnswering(n: number) {
  const create = vi.fn(async (_params: { messages: { role: string; content: string }[] }) => ({
    choices: [
      {
        message: {
          content: JSON.stringify({
            ideas: Array.from({ length: n }, (_, i) => ({
              title: `Morning idea ${i + 1}`,
              angle: `Angle ${i + 1}`,
              mechanism: `Why idea ${i + 1} holds`,
              seedHook: `Seed hook ${i + 1}`,
              needsTake: false,
              topic: "morning routines",
              take: `Take ${i + 1}`,
              format: null,
              personaStops: 7 - i,
              stopQuote: `Quote ${i + 1}`,
            })),
          }),
        },
      },
    ],
  }));
  (getQwenClient as ReturnType<typeof vi.fn>).mockReturnValue({ chat: { completions: { create } } });
  const contracts = () =>
    create.mock.calls.map((c) => c[0].messages.find((m) => m.role === "system")!.content.match(/exactly (\d+) STRONG/)?.[1]);
  return { create, contracts };
}

const call = (id: string, args: string): StreamChunk[] => [
  { choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name: "generate_ideas" } }] } }] },
  { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args } }] } }] },
];
const text = (s: string): StreamChunk[] => [{ choices: [{ delta: { content: s } }] }];

/** The chat model, scripted round by round, keeping every request (what it READ back). */
function chatModel(rounds: StreamChunk[][]) {
  const seen: Array<{ messages: Array<{ role: string; content?: string }> }> = [];
  let i = 0;
  const stream = (async (params: never) => {
    seen.push(params);
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  }) as unknown as StreamingChatComplete;
  const toolResults = () =>
    (seen.at(-1)?.messages ?? []).filter((m) => m.role === "tool").map((m) => JSON.parse(m.content ?? "{}"));
  return { stream, toolResults };
}

const till = () => ({ gate: vi.fn(async () => ({ allowed: true, tier: "pro" as const })), bill: vi.fn(async () => {}) });

const run = (stream: StreamingChatComplete, billing: ReturnType<typeof till>, onBlock = vi.fn()) =>
  runChatAgentStream(
    {
      ask: "Give me 5 video ideas about morning routines for busy parents.",
      context: { platform: "tiktok", profileRow: null, audience: null },
      systemPrompt: "sys",
      onToken: vi.fn(),
      onBlock,
    },
    { streamComplete: stream, model: "test-model", seed: 1, billing, skills: [ideasTool] },
  );

describe("'Give me 5 video ideas…' through the chat agent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("the ideas tool offers the model a count slot, as the hooks tool does", () => {
    const props = (ideasTool.schema as { function: { parameters: { properties: Record<string, unknown> } } }).function
      .parameters.properties;
    expect(props).toHaveProperty("count");
  });

  it("ONE paid run: the make-up call for the fifth is refused, the writer is called once, the till charges once", async () => {
    const writer = writerAnswering(4);
    const billing = till();
    const onBlock = vi.fn();
    const chat = chatModel([
      call("c1", '{"topic":"morning routines for busy parents","count":5}'),
      // What production did next: read "4 card(s)" against the creator's 5 and ask for one more.
      call("c2", '{"topic":"morning routines for busy parents","count":1}'),
      text("Four ideas are up; ask me for another and I'll make it."),
    ]);

    const res = await run(chat.stream, billing, onBlock);

    expect(writer.create).toHaveBeenCalledTimes(1);
    expect(writer.contracts()).toEqual(["4"]);
    expect(billing.bill).toHaveBeenCalledTimes(1);
    expect(onBlock.mock.calls.filter(([b]) => (b as { type: string }).type === "idea-card")).toHaveLength(4);
    expect(res.skillRuns).toHaveLength(1);
    expect(res.toolCalls.map((t) => t.note ?? "ran")).toEqual(["ran", "already ran"]);

    const [first, second] = chat.toolResults();
    expect(first).toMatchObject({ produced: "4 card(s)", asked_for: 5 });
    expect(first.shortfall).toContain("4 of the 5");
    // The real reason, from the runner's own cap: the live check caught an invented one.
    expect(first.shortfall).toContain("one run makes at most 4");
    expect(second.error).toContain("already ran in this answer");
  });

  it("'3 ideas' now gets 3: the count reaches the writer's contract and the shelf", async () => {
    const writer = writerAnswering(4); // the writer over-emits; the run still ships what was asked
    const billing = till();
    const onBlock = vi.fn();
    const chat = chatModel([call("c1", '{"topic":"morning routines","count":3}'), text("Three ideas are up.")]);

    const res = await run(chat.stream, billing, onBlock);

    expect(writer.contracts()).toEqual(["3"]);
    expect(onBlock.mock.calls.filter(([b]) => (b as { type: string }).type === "idea-card")).toHaveLength(3);
    expect(res.skillRuns[0]!.blocks).toHaveLength(3);
    expect(chat.toolResults()[0]).not.toHaveProperty("shortfall");
  });
});
