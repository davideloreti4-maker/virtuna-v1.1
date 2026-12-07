/**
 * model.test.ts — the edit agent's one call runs on qwen3.8-flash (`QWEN_UTILITY_MODEL`, owner ruling
 * 2026-12-06: three models only), with the thinking and the token budget the loop chose. The provider
 * client is the one I/O boundary, so it is the only thing replaced; the request is the real code's.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({ chat: { completions: { create: model.create } } }),
}));

import { askQwen } from "../model";

const lastRequest = () => model.create.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  model.create.mockReset();
  model.create.mockResolvedValue({
    choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  });
});

describe("askQwen", () => {
  it("asks qwen3.8-flash, with the thinking and the budget the loop chose", async () => {
    await askQwen([{ role: "user", content: "hi" }], { maxTokens: 600, thinking: false });
    expect(lastRequest()).toMatchObject({ model: "qwen3.8-flash", enable_thinking: false, max_tokens: 600 });

    await askQwen([{ role: "user", content: "hi" }], { maxTokens: 2400, thinking: true });
    expect(lastRequest()).toMatchObject({ model: "qwen3.8-flash", enable_thinking: true, max_tokens: 2400 });
  });
});
