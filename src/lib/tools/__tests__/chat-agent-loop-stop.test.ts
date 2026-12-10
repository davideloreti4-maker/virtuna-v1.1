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
    stop.abort("stop");
    const stream = scripted([[textChunk("Part one.")]]);
    const checkpoint = vi.fn(async () => {});
    await runChatAgentStream(input(), { streamComplete: stream, model: "m", seed: 1, skills: [], signal: stop.signal, checkpoint });
    expect(stream).not.toHaveBeenCalled();
    // A later round's flag read stops the turn before that round's model call.
    const stop2 = new AbortController();
    const stream3 = scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("never")]]);
    const checkpoint2 = vi.fn(async () => stop2.abort("stop"));
    await runChatAgentStream(input(), {
      streamComplete: stream3,
      model: "m",
      seed: 1,
      signal: stop2.signal,
      checkpoint: checkpoint2,
      skills: [hooksSkill(async () => ({ blocks: [], warnings: [] }))],
      billing: { gate: async () => ({ allowed: true }), bill: vi.fn() },
    });
    expect(stream3).toHaveBeenCalledTimes(1);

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

  it("a Stop during a run ends the turn: no further round, no further flag read (only the read after the run)", async () => {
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

describe("runChatAgentStream — the final fix wave (C1, I2, Minor 1)", () => {
  it("round 1 reads no flag (the turn's first token waits on nothing); round 2 does, before its model call", async () => {
    const stream = scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("Five hooks are up.")]]);
    const readAtCall: number[] = [];
    const checkpoint = vi.fn(async () => void readAtCall.push(stream.mock.calls.length));
    await runChatAgentStream(input(), {
      streamComplete: stream,
      model: "m",
      seed: 1,
      checkpoint,
      skills: [hooksSkill(async () => ({ blocks: [], warnings: [] }))],
      billing: { gate: async () => ({ allowed: true }), bill: vi.fn() },
    });
    expect(stream).toHaveBeenCalledTimes(2);
    // One read after the run (it made no cards here), one at round 2's head; none before round 1.
    expect(readAtCall[0]).toBeGreaterThan(0);
    expect(readAtCall).toEqual([1, 1]);
  });

  it("a Stop flag set while a run worked is read when it returns, even with no disconnect: no write, no bill, no frame", async () => {
    // The platform never reports the disconnect (Vercel without cancellation): the signal is only
    // ever aborted by a flag read, never by the request.
    const stop = new AbortController();
    let flag = false;
    const checkpoint = vi.fn(async () => {
      if (flag) stop.abort("stop");
    });
    const persistRun = vi.fn();
    const bill = vi.fn();
    const inp = input();
    const res = await runChatAgentStream(inp, {
      streamComplete: scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("never")]]),
      model: "m",
      seed: 1,
      signal: stop.signal,
      checkpoint,
      skills: [
        hooksSkill(async () => {
          flag = true; // the creator pressed Stop while the run worked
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

  it("a Stop that lands during a corpus search shows and saves no sources card", async () => {
    const stop = new AbortController();
    const row = {
      handle: "creator1",
      videoUrl: "https://tiktok.com/@creator1/video/1",
      coverUrl: null,
      multiplier: 12,
      views: 900_000,
      baselineLabel: "vs their usual views",
      fitLabel: "adjacent",
      hookArchetype: "contrarian",
      spokenHook: "You've been lied to about X.",
      hookTemplate: "You've been lied to about [X].",
    };
    // The search's own I/O (embed + RPC) is the fake; the Stop lands while it is out.
    const executeCorpus = vi.fn(async () => {
      stop.abort("stop");
      return {
        content: JSON.stringify({ count: 1, grounded: true }),
        examples: [row],
        citable: [row],
        record: { round: 1, query: "hooks about X", axis: "topical", rows: 1, grounded: true, warrant: "topical" },
      };
    });
    const inp = { ...input(), grounding: true };
    const res = await runChatAgentStream(inp, {
      streamComplete: scripted([callChunks("search_corpus", { query: "hooks about X" }), [textChunk("never")]]),
      model: "m",
      seed: 1,
      signal: stop.signal,
      skills: [],
      executeCorpus: executeCorpus as never,
    });
    expect(executeCorpus).toHaveBeenCalledTimes(1);
    expect(inp.onBlock).not.toHaveBeenCalled();
    expect(res.uiBlocks).toEqual([]);
  });

  it("a Stop that lands before an emit_card or revise_remix call runs neither", async () => {
    const BRIEF = { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." }, body: [{ kind: "bullets", items: ["Post before it is ready."] }] }] };
    const stop = new AbortController();
    // The round's stream ends, then the Stop lands, before its calls run.
    const stream = vi.fn(async () =>
      (async function* () {
        yield { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "emit_card", arguments: JSON.stringify(BRIEF) } }] } }] } as StreamChunk;
        yield {
          choices: [
            {
              delta: {
                tool_calls: [
                  { index: 1, id: "c2", function: { name: "revise_remix", arguments: '{"blueprintId":"bp1","variant":0,"beats":[1],"note":"softer"}' } },
                ],
              },
            },
          ],
        } as StreamChunk;
        stop.abort("stop");
      })(),
    ) as unknown as StreamingChatComplete;
    const getBlueprint = vi.fn(async () => null);
    const inp = { ...input(), composedCards: true };
    const res = await runChatAgentStream(inp, {
      streamComplete: stream,
      model: "m",
      seed: 1,
      signal: stop.signal,
      // A paying creator's turn: a turn that binds no generator is offered no emit_card at all.
      skills: [hooksSkill(async () => ({ blocks: [], warnings: [] }))],
      remix: { service: {} as never, userId: "u1", getBlueprint, updateVariantScript: vi.fn(), reviseBeats: vi.fn() },
    });
    expect(inp.onBlock).not.toHaveBeenCalled();
    expect(getBlueprint).not.toHaveBeenCalled();
    expect(res.toolCalls.map((t) => t.name)).not.toContain("emit_card");
    expect(res.toolCalls.map((t) => t.name)).not.toContain("revise_remix");
  });

  it("without a Stop, the same emit_card round renders its card (the guard above is not vacuous)", async () => {
    const BRIEF = { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." }, body: [{ kind: "bullets", items: ["Post before it is ready."] }] }] };
    const inp = { ...input(), composedCards: true };
    await runChatAgentStream(inp, {
      streamComplete: scripted([callChunks("emit_card", BRIEF), [textChunk("That's the brief.")]]),
      model: "m",
      seed: 1,
      signal: new AbortController().signal,
      skills: [hooksSkill(async () => ({ blocks: [], warnings: [] }))],
    });
    expect(inp.onBlock).toHaveBeenCalled();
  });
});
