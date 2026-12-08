/**
 * chat-agent-loop-usage.test.ts — who a chat turn's model calls are billed to (usage meter phase 1). The
 * streamed model, the skill and the ledger's database writer are the I/O boundaries and are scripted; the
 * loop, the usage scope (usage-context.ts) and the row building (cost-ledger.ts) are the real code. Each
 * scripted model call records its cost the way the metering fetch does (`recordCost` when the call ends), so
 * a row's tag is whatever scope the loop ran that call in.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { _setCostWriterForTest, recordCost, type CostRow } from "@/lib/billing/cost-ledger";
import { metered, noteUsageUser } from "@/lib/billing/usage-context";
import { runChatAgentStream, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";

// Back to the shared setup's no-op writer (src/test/setup.ts), never the real database one.
afterEach(() => _setCostWriterForTest({ insert: async () => {}, markDelivered: async () => {} }));

const cost = (model: string) => ({ provider: "qwen" as const, model, inputTokens: 100, outputTokens: 10, usd: 0.000195, estimated: false });

const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const toolCall = (index: number, id: string, name: string, args: string): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: args } }] } }],
});

/** rounds[i] is the i-th model call; each call records its cost when its stream ends, as the metering fetch does. */
function scripted(rounds: StreamChunk[][]): StreamingChatComplete {
  let i = 0;
  return vi.fn(async () => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      try {
        for (const c of chunks) yield c;
      } finally {
        recordCost(cost("loop-model"));
      }
    })();
  }) as unknown as StreamingChatComplete;
}

describe("runChatAgentStream [usage attribution]", () => {
  it("tags the loop's own model calls `chat` and a dispatched skill's calls with the skill's action", async () => {
    const rows: CostRow[] = [];
    _setCostWriterForTest({
      insert: async (row) => {
        rows.push(row);
      },
      markDelivered: async () => {},
    });
    const ideas: SkillTool = {
      name: "generate_ideas",
      skillKey: "ideas",
      billable: "ideas",
      schema: { type: "function", function: { name: "generate_ideas", parameters: { type: "object", properties: {} } } },
      // The skill's own model call (the real model is scripted away, so the run records it itself).
      run: vi.fn(async () => {
        recordCost(cost("skill-model"));
        return { blocks: [{ type: "idea-card", props: { topic: "morning routines" } }], warnings: [] };
      }),
    };
    const stream = scripted([
      [toolCall(0, "c1", "generate_ideas", '{"topic":"morning routines"}')],
      [textChunk("Made you one angle.")],
    ]);

    await metered(async () => {
      noteUsageUser("u1", "chat"); // what the chat route's gate names
      await runChatAgentStream(
        {
          ask: "give me an idea about morning routines",
          context: { platform: "tiktok", profileRow: null, audience: null },
          systemPrompt: "sys",
          onToken: vi.fn(),
          onBlock: vi.fn(),
        },
        {
          streamComplete: stream,
          model: "test-model",
          seed: 1,
          skills: [ideas],
          billing: { gate: async () => ({ allowed: true, tier: "pro" as const }), bill: async () => {} },
        },
      );
    })();

    await vi.waitFor(() => expect(rows).toHaveLength(3));
    expect(rows.map((r) => [r.model, r.action, r.user_id])).toEqual([
      ["loop-model", "chat", "u1"], // the round that chose the skill
      ["skill-model", "ideas", "u1"], // the skill's run
      ["loop-model", "chat", "u1"], // the closing round
    ]);
    expect(new Set(rows.map((r) => r.request_id)).size).toBe(1);
  });
});
