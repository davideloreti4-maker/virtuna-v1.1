/**
 * Cost accounting for the platform's default model.
 *
 * `qwen3.7-flash` (the reasoning model since 2026-08-04) is priced by DashScope in CONTEXT BANDS,
 * not at one flat rate, and it is deliberately absent from the flat `PRICING` table. Two things can
 * go silently wrong there and both cost real money to discover:
 *   1. a banded model falling through to the unknown-model path, which rates it as qwen3.6-flash —
 *      8× the true base rate — while logging a warning nobody reads;
 *   2. a long call (video + 10 personas) rated at the cheap ≤32K band, understating every heavy run.
 * The band is chosen by INPUT size and moves BOTH rates, so these tests pin the boundaries.
 */

import { describe, expect, it, beforeEach } from "vitest";
import { calculateCost, _resetCostWarnedModelsForTest } from "../cost";

beforeEach(() => _resetCostWarnedModelsForTest());

const cents = (usd: number) => usd * 100;

describe("calculateCost — banded pricing for qwen3.7-flash", () => {
  it("rates a short call at the base band ($0.03 / $0.13 per M)", () => {
    const c = calculateCost("qwen3.7-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(c).toBeCloseTo(cents((10_000 * 0.03 + 1_000 * 0.13) / 1_000_000), 10);
  });

  it("steps to the mid band past 32K input — and the OUTPUT rate steps with it", () => {
    const c = calculateCost("qwen3.7-flash", { prompt_tokens: 40_000, completion_tokens: 1_000 });
    expect(c).toBeCloseTo(cents((40_000 * 0.10 + 1_000 * 0.40) / 1_000_000), 10);
    // the same output, one band down, is cheaper — proving output is not pinned to a flat rate
    const base = calculateCost("qwen3.7-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(c).toBeGreaterThan(base);
  });

  it("steps to the top band past 256K input", () => {
    const c = calculateCost("qwen3.7-flash", { prompt_tokens: 300_000, completion_tokens: 2_000 });
    expect(c).toBeCloseTo(cents((300_000 * 0.20 + 2_000 * 0.80) / 1_000_000), 10);
  });

  it("holds the boundary exactly: 32,000 is the base band, 32,001 is not", () => {
    const at = calculateCost("qwen3.7-flash", { prompt_tokens: 32_000, completion_tokens: 0 });
    const over = calculateCost("qwen3.7-flash", { prompt_tokens: 32_001, completion_tokens: 0 });
    expect(at).toBeCloseTo(cents((32_000 * 0.03) / 1_000_000), 10);
    expect(over).toBeCloseTo(cents((32_001 * 0.10) / 1_000_000), 10);
  });

  it("never falls through to the unknown-model default — flash is an order of magnitude cheaper", () => {
    const flash = calculateCost("qwen3.7-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    // qwen3.6-flash is the unknown-model fallback ($0.25/$1.50); mis-resolving would inflate ~8×
    const fallback = calculateCost("qwen3.6-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(flash).toBeLessThan(fallback / 4);
  });

  it("still rates the flat-priced models, including the plus rollback target", () => {
    const plus = calculateCost("qwen3.7-plus", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(plus).toBeCloseTo(cents((10_000 * 0.40 + 1_000 * 1.60) / 1_000_000), 10);
    // the omni audio sensor, at the provider's list (2026-11-25): $0.40 text/image/video in, $2.20 text out
    const omni = calculateCost("qwen3.5-omni-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(omni).toBeCloseTo(cents((10_000 * 0.40 + 1_000 * 2.20) / 1_000_000), 10);
  });

  it("rates the 3.8 models at their own list price, not the unknown-model fallback", () => {
    // qwen3.8-flash is FLAT: the same rate at 10K input as at 300K (no bands, unlike 3.7-flash)
    const short = calculateCost("qwen3.8-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(short).toBeCloseTo(cents((10_000 * 0.15 + 1_000 * 0.47) / 1_000_000), 10);
    const long = calculateCost("qwen3.8-flash", { prompt_tokens: 300_000, completion_tokens: 1_000 });
    expect(long).toBeCloseTo(cents((300_000 * 0.15 + 1_000 * 0.47) / 1_000_000), 10);
    const omni38 = calculateCost("qwen3.8-omni-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(omni38).toBeCloseTo(cents((10_000 * 0.15 + 1_000 * 0.47) / 1_000_000), 10);
    // the fallback ($0.25 / $1.50, qwen3.6-flash) is what a 3.8 trial was billed at before these rows
    const fallback = calculateCost("qwen3.6-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(short).toBeLessThan(fallback);
  });

  it("rates qwen4-max (the writing model) at its own list price, not the unknown-model fallback", () => {
    // list, 2026-12-06: $1.50 in / $4.50 out per M. With no row it was costed as qwen3.6-flash
    // ($0.25 / $1.50): a sixth of the true input price and a third of the output.
    const max = calculateCost("qwen4-max", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(max).toBeCloseTo(cents((10_000 * 1.5 + 1_000 * 4.5) / 1_000_000), 10);
    const fallback = calculateCost("qwen3.6-flash", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(max).toBeGreaterThan(fallback * 3);
  });

  it("falls back on a genuinely unknown model rather than throwing", () => {
    expect(() => calculateCost("qwen9-imaginary", { prompt_tokens: 100, completion_tokens: 10 })).not.toThrow();
  });
});
