/**
 * Group B requests stay byte-identical through the model-registry move (engine program Part 1a-i,
 * Task 6). These calls feed numbers creators see, so only HOW the model name is obtained may change,
 * never what is sent.
 *
 * The snapshot was written BEFORE the swap, from today's code. A diff here is a bug in the swap:
 * fix the code, never update the snapshot.
 *
 * The model API is the one boundary mocked (the `openai` package): each request is recorded as the
 * exact JSON it would send, and the real runners, prompt builders and envelopes run.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const { sent } = vi.hoisted(() => {
  // A model env var set on this machine must not leak into the snapshot.
  for (const name of ["FLASH_MODEL", "QWEN_REASONING_MODEL", "QWEN_ROLE_TEXT_READ"]) delete process.env[name];
  process.env.DASHSCOPE_API_KEY = "test-key";
  return { sent: [] as string[] };
});

vi.mock("openai", () => {
  const MockOpenAI = vi.fn(function (this: Record<string, unknown>) {
    this.chat = {
      completions: {
        create: async (params: unknown) => {
          sent.push(JSON.stringify(params));
          return { choices: [{ message: { content: "{}" } }] };
        },
      },
    };
  });
  return { default: MockOpenAI };
});

import { runFlashTextMode, runFlashTextModeBatch } from "../run-flash-text-mode";
import { runPredictPanel } from "../run-predict-panel";

const TEXT = "POV: you finally fixed your sleep schedule and this is day 3";

describe("group B requests stay byte-identical through the registry move", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it("text read, generic panel (runFlashTextMode)", async () => {
    // "{}" fails the 10-persona schema after the call; the request is what this test is about.
    await expect(runFlashTextMode(TEXT, "hook")).rejects.toThrow(/FlashResultSchema/);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchSnapshot();
  });

  it("text read, niche panel + repaint + every lens (runFlashTextMode)", async () => {
    await expect(
      runFlashTextMode(
        TEXT,
        "idea",
        { niche: "fitness", contentType: null },
        { skeptic: "A coach who has seen every sleep hack fail." },
        "sell",
        "socials",
        "share",
      ),
    ).rejects.toThrow(/FlashResultSchema/);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchSnapshot();
  });

  it("text read, batch (runFlashTextModeBatch)", async () => {
    await runFlashTextModeBatch(
      [
        { id: "a", text: TEXT },
        { id: "b", text: "Stop scrolling if you sleep less than 6 hours" },
      ],
      "hook",
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchSnapshot();
  });

  it("predict panel (runPredictPanel)", async () => {
    await runPredictPanel(
      "Will this creator reach 100k followers by June?",
      { archetypes: ["skeptic", "strategist"], successCriterion: "Name the sharpest risk.", customContext: ["Posts daily."] },
      undefined,
      { nonce: "fixednonce01" },
    ).catch(() => undefined); // a parse failure after the call is irrelevant here
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchSnapshot();
  });
});
