import { afterEach, describe, expect, it, vi } from "vitest";
import { CREATIVE_MAX_TOKENS, CREATIVE_THINKING_BUDGET, CREATIVE_TOOLS, creative, creativeOn, type QwenParams } from "../creative";
import { roleModel } from "../roles";

const flash: QwenParams = {
  model: "qwen3.7-flash",
  messages: [{ role: "system", content: "s" }, { role: "user", content: "u" }],
  response_format: { type: "json_object" },
  temperature: 0,
  seed: 7,
  max_tokens: 1500,
  enable_thinking: false,
};

afterEach(() => vi.unstubAllEnvs());

describe("creative", () => {
  it("moves a tool that is on to the big model: thinking on and capped, a long ceiling, no greedy sampling", () => {
    expect(creative("hooks", flash)).toEqual({
      model: roleModel("write"),
      messages: flash.messages,
      response_format: { type: "json_object" },
      enable_thinking: true,
      thinking_budget: CREATIVE_THINKING_BUDGET,
      max_tokens: CREATIVE_MAX_TOKENS,
    });
    expect([roleModel("write"), CREATIVE_THINKING_BUDGET, CREATIVE_MAX_TOKENS]).toEqual(["qwen4-max", 1500, 32000]);
  });

  it("leaves the input as it was", () => {
    const copy = structuredClone(flash);
    creative("script", flash);
    expect(flash).toEqual(copy);
  });

  it("gives a tool that is off its params back untouched", () => {
    vi.stubEnv("QWEN_CREATIVE_TOOLS", "script, ideas");
    expect(creative("hooks", flash)).toBe(flash);
    expect(creative("remix", flash)).toBe(flash);
    expect(creativeOn("script")).toBe(true);
    expect(creativeOn("ideas")).toBe(true);
  });

  it("turns every tool off with an empty list", () => {
    vi.stubEnv("QWEN_CREATIVE_TOOLS", "");
    expect(CREATIVE_TOOLS.map(creativeOn)).toEqual(CREATIVE_TOOLS.map(() => false));
  });

  it("has every tool on when the list is not set", () => {
    expect(process.env.QWEN_CREATIVE_TOOLS).toBeUndefined();
    expect(CREATIVE_TOOLS.map(creativeOn)).toEqual(CREATIVE_TOOLS.map(() => true));
    expect(CREATIVE_TOOLS).toEqual(["hooks", "script", "ideas", "remix", "chat", "web"]);
  });
});
