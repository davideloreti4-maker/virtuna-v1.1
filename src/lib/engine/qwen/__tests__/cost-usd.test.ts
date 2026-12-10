/**
 * usageToUsd — the dollars the usage ledger stores per call. Rates are the provider's list prices
 * already held in cost.ts; these tests pin the arithmetic and the "estimated" flag, which the
 * phase-1 report uses to say how much of the spend was guessed rather than reported.
 */
import { describe, expect, it } from "vitest";
import { usageToUsd } from "../cost";

const M = 1_000_000;

describe("usageToUsd", () => {
  it("prices a reported qwen4-max call at its flat list rate", () => {
    const c = usageToUsd("qwen4-max", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(c.usd).toBeCloseTo((10_000 * 1.5 + 1_000 * 4.5) / M, 12);
    expect(c).toMatchObject({ inputTokens: 10_000, outputTokens: 1_000, audioInputTokens: 0, estimated: false });
  });

  it("uses the context band for qwen3.7-flash, moving both rates", () => {
    const c = usageToUsd("qwen3.7-flash", { prompt_tokens: 40_000, completion_tokens: 1_000 });
    expect(c.usd).toBeCloseTo((40_000 * 0.1 + 1_000 * 0.4) / M, 12);
    expect(c.estimated).toBe(false);
  });

  it("bills omni-flash audio input at $3.00/M and the rest of the input at $0.40/M", () => {
    const c = usageToUsd("qwen3.5-omni-flash", {
      prompt_tokens: 10_000,
      completion_tokens: 500,
      prompt_tokens_details: { audio_tokens: 4_000 },
    });
    expect(c.usd).toBeCloseTo((6_000 * 0.4 + 4_000 * 3.0 + 500 * 2.2) / M, 12);
    expect(c.audioInputTokens).toBe(4_000);
  });

  it("never counts more audio tokens than input tokens", () => {
    const c = usageToUsd("qwen3.5-omni-flash", {
      prompt_tokens: 100,
      completion_tokens: 0,
      prompt_tokens_details: { audio_tokens: 500 },
    });
    expect(c.audioInputTokens).toBe(100);
    expect(c.usd).toBeCloseTo((100 * 3.0) / M, 12);
  });

  it("falls back to estimated tokens when the provider reported none", () => {
    const c = usageToUsd("qwen4-max", undefined);
    expect(c).toMatchObject({ inputTokens: 2_000, outputTokens: 800, estimated: true });
    expect(c.usd).toBeCloseTo((2_000 * 1.5 + 800 * 4.5) / M, 12);
  });

  it("marks an unknown model estimated and prices it like qwen3.6-flash", () => {
    const c = usageToUsd("qwen9-mystery", { prompt_tokens: 1_000, completion_tokens: 1_000 });
    expect(c.estimated).toBe(true);
    expect(c.usd).toBeCloseTo((1_000 * 0.25 + 1_000 * 1.5) / M, 12);
  });

  it("prices the free omni-plus preview at zero without calling it an estimate", () => {
    const c = usageToUsd("qwen3.5-omni-plus", { prompt_tokens: 5_000, completion_tokens: 500 });
    expect(c).toMatchObject({ usd: 0, estimated: false });
  });
});

describe("usageToUsd — cached input", () => {
  it("bills cached input tokens at the model's cache-hit rate when one is published", () => {
    const c = usageToUsd("qwen3.8-omni-flash", {
      prompt_tokens: 10_000,
      completion_tokens: 500,
      prompt_tokens_details: { cached_tokens: 8_000 },
    });
    expect(c.cachedInputTokens).toBe(8_000);
    expect(c.usd).toBeCloseTo((2_000 * 0.15 + 8_000 * 0.016 + 500 * 0.47) / M, 12);
  });

  it("bills qwen3.8-flash cached input at its published $0.016/M hit rate (QWEN-CAPABILITIES.md)", () => {
    const c = usageToUsd("qwen3.8-flash", {
      prompt_tokens: 10_000,
      completion_tokens: 500,
      prompt_tokens_details: { cached_tokens: 8_000 },
    });
    expect(c.cachedInputTokens).toBe(8_000);
    expect(c.usd).toBeCloseTo((2_000 * 0.15 + 8_000 * 0.016 + 500 * 0.47) / M, 12);
  });

  it("bills qwen4-max cached input at the full input rate: its hit price is not published", () => {
    const c = usageToUsd("qwen4-max", {
      prompt_tokens: 2_806,
      completion_tokens: 34,
      prompt_tokens_details: { cached_tokens: 2_560 },
    });
    expect(c.cachedInputTokens).toBe(2_560);
    expect(c.usd).toBeCloseTo((2_806 * 1.5 + 34 * 4.5) / M, 12);
  });

  it("bills cached tokens at the full input rate when no cache-hit rate is known", () => {
    const c = usageToUsd("qwen3.7-flash", {
      prompt_tokens: 10_000,
      completion_tokens: 100,
      prompt_tokens_details: { cached_tokens: 6_000 },
    });
    expect(c.cachedInputTokens).toBe(6_000);
    expect(c.usd).toBeCloseTo((10_000 * 0.03 + 100 * 0.13) / M, 12);
  });

  it("never counts more cached tokens than non-audio input", () => {
    const c = usageToUsd("qwen3.8-omni-flash", {
      prompt_tokens: 1_000,
      completion_tokens: 0,
      prompt_tokens_details: { cached_tokens: 5_000, audio_tokens: 400 },
    });
    expect(c.cachedInputTokens).toBe(600);
  });

  it("reports zero cached tokens when the usage carries none", () => {
    expect(usageToUsd("qwen4-max", { prompt_tokens: 100, completion_tokens: 10 }).cachedInputTokens).toBe(0);
  });
});
