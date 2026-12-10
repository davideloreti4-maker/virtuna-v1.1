/**
 * Group B requests stay byte-identical through the model-registry move (engine program Part 1a-i,
 * Task 6). The fold feeds the audience numbers creators see, so only HOW the model name is obtained
 * may change, never what is sent.
 *
 * The snapshot was written BEFORE the swap, from today's code. A diff here is a bug in the swap:
 * fix the code, never update the snapshot.
 *
 * The model API is the one boundary mocked (the `openai` package): each request is recorded as the
 * exact JSON it would send at the moment it is sent, and the real runFold runs. The answers are the
 * folder's stored real plays (fixtures/stored-plays.ts).
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const { sent } = vi.hoisted(() => {
  // A model or fold env var set on this machine must not leak into the snapshot.
  for (const name of [
    "FOLD_MODEL",
    "QWEN_REASONING_MODEL",
    "QWEN_ROLE_FOLD",
    "FOLD_PLAYS",
    "FOLD_MAX_TOKENS",
    "FOLD_TEMPERATURE",
  ]) {
    delete process.env[name];
  }
  process.env.DASHSCOPE_API_KEY = "test-key";
  return { sent: [] as string[] };
});

vi.mock("openai", async () => {
  const { STORED_PLAY_STAYED_A } = await import("./fixtures/stored-plays");
  const MockOpenAI = vi.fn(function (this: Record<string, unknown>) {
    this.chat = {
      completions: {
        create: async (params: unknown) => {
          sent.push(JSON.stringify(params)); // at send time: the fold mutates temperature per attempt
          return {
            choices: [{ message: { content: JSON.stringify(STORED_PLAY_STAYED_A) } }],
            usage: { prompt_tokens: 1000, completion_tokens: 500 },
          };
        },
      },
    };
  });
  return { default: MockOpenAI };
});

import { runFold } from "../fold";
import { STORED_SEGMENTS, STORED_SLOTS } from "./fixtures/stored-plays";

describe("group B requests stay byte-identical through the registry move", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it("fold, default plays", async () => {
    const outcome = await runFold(STORED_SLOTS, STORED_SEGMENTS, "hook verbatim", [], null);
    expect(outcome.fold_success).toBe(true);
    expect(sent).toHaveLength(3);
    sent.forEach((request, i) => expect(request).toMatchSnapshot(`play ${i + 1}`));
  });

  it("fold, video + audience repaint + instagram", async () => {
    const outcome = await runFold(
      STORED_SLOTS,
      STORED_SEGMENTS,
      "hook verbatim",
      [{ timestamp_ms: 0, intensity_0_1: 0.6, label: "mid" }],
      "https://example.com/clip.mp4",
      undefined,
      { [STORED_SLOTS[0]!.archetype]: "A night-shift nurse who scrolls on her break." },
      [{ seed: 7, temperature: 0 }],
      "instagram",
    );
    expect(outcome.fold_success).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchSnapshot();
  });
});
