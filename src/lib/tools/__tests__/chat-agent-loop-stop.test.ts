/**
 * chat-agent-loop-stop.test.ts — turn durability in the loop (spec §4.3, §4.4): a Stop ends the turn
 * at a round boundary and discards a run that returns after it, and a run's cards are written, then
 * billed, then streamed. Hermetic: only I/O is faked (the streaming completion, the ledger, the
 * skill's engine run, the row write); the loop itself is real.
 */
import { describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";

const CTX = { platform: "tiktok" as const, profileRow: null, audience: null };
const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const callChunks = (name: string, args: object): StreamChunk[] => [
  { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name } }] } }] },
  { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] } }] },
];
function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  return vi.fn(async (_params: Record<string, unknown>, _opts?: { signal?: AbortSignal }) => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  }) as unknown as StreamingChatComplete & ReturnType<typeof vi.fn>;
}
const HOOK_CARD = { type: "hook-card", props: { hookLine: "The cafeteria locks at 2am." } };
function hooksSkill(run: () => Promise<{ blocks: unknown[]; warnings: string[] }>): SkillTool {
  return {
    name: "generate_hooks",
    skillKey: "hooks",
    billable: "hooks",
    schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: { topic: { type: "string" } } } } },
    run,
  } as unknown as SkillTool;
}
const input = () => ({ ask: "hooks for night-shift meal prep", context: CTX, systemPrompt: "sys", onToken: vi.fn(), onBlock: vi.fn() });

describe("runChatAgentStream — Stop and the order of a run", () => {
  it("writes a run's cards, then bills, then streams them", async () => {
    const order: string[] = [];
    const stream = scripted([callChunks("generate_hooks", { topic: "meal prep" }), [textChunk("Five hooks are up.")]]);
    const inp = input();
    inp.onBlock.mockImplementation(() => order.push("stream"));
    await runChatAgentStream(inp, {
      streamComplete: stream,
      model: "m",
      seed: 1,
      skills: [hooksSkill(async () => ({ blocks: [HOOK_CARD], warnings: [] }))],
      billing: { gate: async () => ({ allowed: true }), bill: async () => void order.push("bill") },
      persistRun: async (_run, n) => void order.push(`write:${n}`),
    });
    expect(order).toEqual(["write:0", "bill", "stream"]);
  });

  it("bills nothing and streams nothing when the write fails", async () => {
    const bill = vi.fn();
    const inp = input();
    await expect(
      runChatAgentStream(inp, {
        streamComplete: scripted([callChunks("generate_hooks", { topic: "x" })]),
        model: "m",
        seed: 1,
        skills: [hooksSkill(async () => ({ blocks: [HOOK_CARD], warnings: [] }))],
        billing: { gate: async () => ({ allowed: true }), bill },
        persistRun: async () => {
          throw new Error("db down");
        },
      }),
    ).rejects.toThrow("db down");
    expect(bill).not.toHaveBeenCalled();
    expect(inp.onBlock).not.toHaveBeenCalled();
  });

  it("discards a run that returns after Stop: no write, no bill, no frame", async () => {
    const stop = new AbortController();
    const persistRun = vi.fn();
    const bill = vi.fn();
    const inp = input();
    const res = await runChatAgentStream(inp, {
      streamComplete: scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("never")]]),
      model: "m",
      seed: 1,
      signal: stop.signal,
      skills: [
        hooksSkill(async () => {
          stop.abort("stop");
          return { blocks: [HOOK_CARD], warnings: [] };
        }),
      ],
      billing: { gate: async () => ({ allowed: true }), bill },
      persistRun,
    });
    expect(persistRun).not.toHaveBeenCalled();
    expect(bill).not.toHaveBeenCalled();
    expect(inp.onBlock).not.toHaveBeenCalled();
    expect(res.skillRuns).toHaveLength(0);
  });

  it("starts no round once stopped, and gives the stream the signal", async () => {
    const stop = new AbortController();
    const stream = scripted([[textChunk("Part one.")]]);
    const checkpoint = vi.fn(async () => stop.abort("stop"));
    await runChatAgentStream(input(), { streamComplete: stream, model: "m", seed: 1, skills: [], signal: stop.signal, checkpoint });
    expect(checkpoint).toHaveBeenCalledTimes(1);
    expect(stream).not.toHaveBeenCalled();

    const live = new AbortController();
    const stream2 = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input(), { streamComplete: stream2, model: "m", seed: 1, skills: [], signal: live.signal });
    expect(stream2.mock.calls[0]![1]).toEqual({ signal: live.signal });
  });

  it("admits no run once stopped: no gate, no dispatch, no run", async () => {
    // Stop lands after the round's stream ended and before its tool calls run.
    const stop = new AbortController();
    const stream = vi.fn(async () =>
      (async function* () {
        for (const c of callChunks("generate_hooks", { topic: "x" })) yield c;
        stop.abort("stop");
      })(),
    ) as unknown as StreamingChatComplete;
    const gate = vi.fn(async () => ({ allowed: true }));
    const run = vi.fn(async () => ({ blocks: [HOOK_CARD], warnings: [] }));
    const onDispatch = vi.fn();
    await runChatAgentStream(
      { ...input(), onDispatch },
      { streamComplete: stream, model: "m", seed: 1, signal: stop.signal, skills: [hooksSkill(run)], billing: { gate, bill: vi.fn() } },
    );
    expect(gate).not.toHaveBeenCalled();
    expect(onDispatch).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("a Stop during a run ends the turn: no further round, no further flag read", async () => {
    const stop = new AbortController();
    const stream = scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("never")]]);
    const checkpoint = vi.fn(async () => {});
    await runChatAgentStream(input(), {
      streamComplete: stream,
      model: "m",
      seed: 1,
      signal: stop.signal,
      checkpoint,
      skills: [
        hooksSkill(async () => {
          stop.abort("stop");
          return { blocks: [HOOK_CARD], warnings: [] };
        }),
      ],
      billing: { gate: async () => ({ allowed: true }), bill: vi.fn() },
    });
    expect(stream).toHaveBeenCalledTimes(1);
    expect(checkpoint).toHaveBeenCalledTimes(1);
  });

  it("the dev fault switch throws after round n, and never in production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CHAT_FAULT_AFTER_ROUND", "1");
    const stream = scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("later")]]);
    await expect(
      runChatAgentStream(input(), {
        streamComplete: stream,
        model: "m",
        seed: 1,
        skills: [hooksSkill(async () => ({ blocks: [HOOK_CARD], warnings: [] }))],
        billing: { gate: async () => ({ allowed: true }), bill: async () => {} },
      }),
    ).rejects.toThrow("injected fault");
    vi.stubEnv("NODE_ENV", "production");
    await expect(runChatAgentStream(input(), { streamComplete: scripted([[textChunk("ok")]]), model: "m", seed: 1, skills: [] })).resolves.toBeTruthy();
    // The same two-round turn as above reaches round 2, so this is the line that proves production ignores the switch.
    await expect(
      runChatAgentStream(input(), {
        streamComplete: scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("later")]]),
        model: "m",
        seed: 1,
        skills: [hooksSkill(async () => ({ blocks: [HOOK_CARD], warnings: [] }))],
        billing: { gate: async () => ({ allowed: true }), bill: async () => {} },
      }),
    ).resolves.toMatchObject({ text: "later" });
    vi.unstubAllEnvs();
  });
});
