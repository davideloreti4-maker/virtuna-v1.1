/**
 * hooks-from-idea-anchor.test.ts — what a hooks run is told when an idea rides as its `anchor`
 * (an idea sheet's "Write hooks"), against the same idea riding as `cards`.
 *
 * The real runner and the real assembler; the one stand-in is the model client (the network),
 * which records the request it was sent. As `cards` the idea was a pack of one to rewrite: the run
 * asked for exactly 1 hook under the rewrite label. As `anchor` it is the idea the hooks develop:
 * the run asks for its usual five.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen3.7-plus",
  QWEN_FAST_MODEL: "qwen3.6-flash",
}));

import { getQwenClient } from "@/lib/engine/qwen/client";
import { runHooksPipeline } from "@/lib/tools/runners/hooks-runner";

const IDEA = "The Two-Hour Study Lie — Short sessions stick better.";

type Sent = { messages: { role: string; content: string }[] };

/** The model client: answers with `count` hooks and keeps the request it was sent. */
function modelAnswering(count: number) {
  const create = vi.fn(async (_params: Sent) => ({
    choices: [
      {
        message: {
          content: JSON.stringify({
            hooks: Array.from({ length: count }, (_, i) => ({
              hookLine: `Hook line ${i + 1} about studying in short sessions`,
              mechanism: `Why hook ${i + 1} holds attention`,
              seedHook: `Seed ${i + 1}`,
              channel: "spoken",
              needsTake: false,
              personaStops: 6,
              stopQuote: `Quote ${i + 1}`,
            })),
          }),
        },
      },
    ],
  }));
  (getQwenClient as ReturnType<typeof vi.fn>).mockReturnValue({ chat: { completions: { create } } });
  const sent = () => {
    const { messages } = create.mock.calls[0]![0];
    return {
      system: messages.find((m) => m.role === "system")!.content,
      user: messages.find((m) => m.role === "user")!.content,
    };
  };
  return { create, sent };
}

describe("a hooks run for one idea", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("the idea as `anchor`: the usual five hooks, under the label of the idea they develop", async () => {
    const model = modelAnswering(5);
    const result = await runHooksPipeline({ ask: "Write hooks for idea 2.", platform: "tiktok", profileRow: null, anchor: IDEA });

    const { system, user } = model.sent();
    expect(system).toContain('Return a "hooks" array of exactly 5 ');
    expect(user).toContain("the chosen idea these hooks develop");
    expect(user).toContain(IDEA);
    expect(user).not.toContain("REWRITE these exact hooks");
    expect(result.blocks).toHaveLength(5);
  });

  it("the same idea as `cards` (what the button used to send): one hook, under the rewrite label", async () => {
    const model = modelAnswering(1);
    const result = await runHooksPipeline({ ask: "Write hooks for idea 2.", platform: "tiktok", profileRow: null, cards: [IDEA] });

    const { system, user } = model.sent();
    expect(system).toContain('Return a "hooks" array of exactly 1 ');
    expect(user).toContain("REWRITE these exact hooks");
    expect(user).not.toContain("the chosen idea these hooks develop");
    expect(result.blocks).toHaveLength(1);
  });
});
