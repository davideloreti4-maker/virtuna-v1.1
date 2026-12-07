/**
 * utility-model.test.ts — the small non-scoring calls run on qwen3.8-flash with thinking sent off
 * (owner ruling 2026-12-06: three models only). The provider client is the one I/O boundary, so it is
 * the only thing replaced; the request each call builds is the real code's.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({ chat: { completions: { create: model.create } } }),
}));

import { QWEN_UTILITY_MODEL } from "../models";
import { distillSearchQuery } from "@/lib/grounding/distill-query";
import { askQwen } from "@/lib/edit/agent/model";

const answer = (content: string) => ({
  choices: [{ message: { content }, finish_reason: "stop" }],
  usage: { prompt_tokens: 10, completion_tokens: 5 },
});
const lastRequest = () => model.create.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => model.create.mockReset());

describe("QWEN_UTILITY_MODEL", () => {
  it("is qwen3.8-flash unless the env rolls it back", () => {
    expect(QWEN_UTILITY_MODEL).toBe("qwen3.8-flash");
  });

  it("the search-query distill asks it, thinking off", async () => {
    model.create.mockResolvedValue(answer('{"query": "AI audience simulation tool"}'));
    const ask =
      "give me 3 hooks i can use for my new video about this new crazy platform that " +
      "lets you simulate how your personal audience will react to your video before you post it";
    await distillSearchQuery(ask);
    expect(lastRequest()).toMatchObject({ model: "qwen3.8-flash", enable_thinking: false });
  });

  it("the edit agent asks it, with the thinking the loop chose", async () => {
    model.create.mockResolvedValue(answer("{}"));
    await askQwen([{ role: "user", content: "hi" }], { maxTokens: 600, thinking: false });
    expect(lastRequest()).toMatchObject({ model: "qwen3.8-flash", enable_thinking: false, max_tokens: 600 });
  });
});
