/**
 * chat-agent-loop-summary.test.ts — the rolling summary reaches the model as ONE app note right after the
 * system message (spec 2026-12-08-chat-rolling-summary-design.md §4.4), and nowhere else: not in the
 * system prompt, not as a prior turn, not in the conversation digest a skill receives.
 */
import { describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type StreamChunk, type StreamingChatComplete, type ChatAgentPriorTurn } from "@/lib/tools/chat-agent-loop";
import type { SkillRunContext, SkillTool } from "@/lib/tools/skill-dispatch";
import { summaryNote } from "@/lib/threads/thread-summary";

const CTX = { platform: "tiktok" as const, profileRow: null, audience: null };
const PRIOR: ChatAgentPriorTurn[] = [
  { role: "user", text: "question 10" },
  { role: "assistant", text: "answer 10" },
];
const SUMMARY = "The creator's dog is Biscuit; they film on Tuesdays.";

type Sent = Array<{ role: string; content: unknown }>;

function recording(rounds: StreamChunk[][]) {
  let i = 0;
  // What the model was SENT on each call, copied at call time: the loop keeps appending to the same array
  // (its own reply, tool results) after the call returns, so the recorded call argument is not a snapshot.
  const sent: Sent[] = [];
  const fn = vi.fn(async (params: Record<string, unknown>) => {
    sent.push([...(params.messages as Sent)]);
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  });
  return { fn: fn as unknown as StreamingChatComplete, messages: (call = 0) => sent[call]! };
}
const text = (t: string): StreamChunk => ({ choices: [{ delta: { content: t } }] });

async function run(threadSummary: string | undefined, rounds: StreamChunk[][] = [[text("ok")]], skills: SkillTool[] = []) {
  const stream = recording(rounds);
  await runChatAgentStream(
    {
      ask: "what's my dog's name?",
      context: CTX,
      systemPrompt: "sys",
      priorTurns: PRIOR,
      currentAsk: "what's my dog's name?",
      ...(threadSummary === undefined ? {} : { threadSummary }),
      onToken: vi.fn(),
      onBlock: vi.fn(),
    },
    { streamComplete: stream.fn, skills, model: "test-model", seed: 1, billing: { gate: vi.fn(async () => ({ allowed: true, tier: "pro" as const })), bill: vi.fn(async () => {}) } },
  );
  return stream;
}

describe("the loop and the thread summary", () => {
  it("replays the summary as one user-role app note right after the system message", async () => {
    const m = (await run(SUMMARY)).messages();
    expect(m[0]!.role).toBe("system");
    expect(m[0]!.content).not.toContain("Biscuit");
    expect(m[1]).toEqual({ role: "user", content: summaryNote(SUMMARY) });
    expect(m[2]).toEqual({ role: "user", content: "question 10" });
    expect(m.at(-1)).toEqual({ role: "user", content: "what's my dog's name?" });
    expect(m).toHaveLength(5);
  });

  it("without a summary, the messages are exactly what they were", async () => {
    const without = (await run(undefined)).messages();
    const empty = (await run("")).messages();
    expect(without).toHaveLength(4);
    expect(without[1]).toEqual({ role: "user", content: "question 10" });
    expect(empty).toEqual(without);
  });

  it("a skill's conversation digest never carries the summary", async () => {
    let seen: SkillRunContext | null = null;
    const skill: SkillTool = {
      name: "generate_hooks",
      skillKey: "hooks",
      billable: "hooks",
      schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
      run: async (_a, ctx) => {
        seen = ctx;
        return { blocks: [], warnings: [] };
      },
    };
    await run(SUMMARY, [
      [
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "generate_hooks" } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify({ topic: "dog" }) } }] } }] },
      ],
      [],
    ], [skill]);
    expect(seen).not.toBeNull();
    expect(JSON.stringify(seen!.conversation ?? "")).not.toContain("Biscuit");
  });
});
