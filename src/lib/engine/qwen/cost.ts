import { createLogger } from "@/lib/logger";

const log = createLogger({ module: "engine.qwen.cost" });

// Per-token rates ($/token). Unknown models fall back to qwen3.6-flash pricing — never throws.
// qwen3.5-omni-plus is free during preview; we track tokens at $0 so GA cost projection works.
//
// Rows marked "list" are the provider's own International (Singapore) prices, read 2026-11-25 on
// Alibaba Cloud Model Studio's pricing page: https://www.alibabacloud.com/help/en/model-studio/model-pricing
// (our endpoint, dashscope-intl, is that region). The other rows predate that check.
// ⚠️ This table holds ONE input and ONE output rate per model. It cannot hold a price per input
// modality (omni bills audio input at a different rate).
// `usageToUsd` prices cache hits (CACHED_INPUT_RATE); `calculateCost` does not.
const PRICING: Record<string, { input: number; output: number }> = {
  "qwen3.5-omni-plus":  { input: 0.00 / 1_000_000, output: 0.00 / 1_000_000 }, // preview: free
  // list, 2026-11-25: input $0.40/M for text, image and video, but $3.00/M for AUDIO, which this
  // table cannot hold (audio tokens are under-billed here at $0.40); output $2.20/M for text (the
  // only output we ask for; text + audio output is $11.90/M). Was $0.10 / $0.40 until 2026-11-25.
  "qwen3.5-omni-flash": { input: 0.40 / 1_000_000, output: 2.20 / 1_000_000 },
  // list, 2026-11-25 (pricing page, Qwen Omni table): one input price for every modality, $0.15/M
  // (cache hit $0.016/M, in CACHED_INPUT_RATE); output $0.47/M. Not used by default.
  "qwen3.8-omni-flash": { input: 0.15 / 1_000_000, output: 0.47 / 1_000_000 },
  // list, 2026-11-25 (pricing page, Qwen Flash table, and the model page
  // https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash): FLAT $0.15 / $0.47 per M for
  // any input up to 1M, unlike qwen3.7-flash's bands below. Not adopted on 2026-11-25; the default
  // of the `utility` role (qwen/roles.ts) since 2026-12-07.
  "qwen3.8-flash":      { input: 0.15 / 1_000_000, output: 0.47 / 1_000_000 },
  "qwen3.6-plus":       { input: 0.40 / 1_000_000, output: 2.40 / 1_000_000 },
  // qwen3.7-plus (Apollo, 2026-06-11): current promo rate (limited-time 20% off:
  // input $0.5→$0.4, output $2.0→$1.6). Revert to $0.50/$2.00 when the promo ends.
  "qwen3.7-plus":       { input: 0.40 / 1_000_000, output: 1.60 / 1_000_000 },
  "qwen3.6-flash":      { input: 0.25 / 1_000_000, output: 1.50 / 1_000_000 },
  "qwen3-max":          { input: 1.20 / 1_000_000, output: 6.00 / 1_000_000 },
  // list, 2026-12-06 (the model page, International:
  // https://www.alibabacloud.com/help/en/model-studio/qwen4-max): FLAT $1.50 / $4.50 per M for any
  // input up to 1M, the same with thinking on or off. The writing model (creative.ts); with no row
  // here its calls were costed at the unknown-model fallback ($0.25 / $1.50).
  "qwen4-max":          { input: 1.50 / 1_000_000, output: 4.50 / 1_000_000 },
  "qwq-plus":           { input: 0.80 / 1_000_000, output: 2.40 / 1_000_000 },
};

/**
 * Models DashScope prices in CONTEXT-LENGTH BANDS rather than at one flat rate. The band is
 * chosen by the INPUT size and moves both rates together, so a long call is dearer per token in
 * both directions. Flat-rating one of these would understate every heavy call — and the heavy
 * calls here are exactly the ones that matter (the fold ships a video plus 10 personas × N
 * segments; Apollo ships a video plus its thinking budget).
 *
 * qwen3.7-flash (2026-08-04, the platform reasoning model): $0.03/$0.13 per M up to 32K input,
 * $0.10/$0.40 through 256K, $0.20/$0.80 through 1M. Matches the provider's list on 2026-11-25
 * (pricing page above, Qwen Flash table, International).
 */
const TIERED_PRICING: Record<string, { maxInputTokens: number; input: number; output: number }[]> = {
  "qwen3.7-flash": [
    { maxInputTokens:  32_000, input: 0.03 / 1_000_000, output: 0.13 / 1_000_000 },
    { maxInputTokens: 256_000, input: 0.10 / 1_000_000, output: 0.40 / 1_000_000 },
    { maxInputTokens: Infinity, input: 0.20 / 1_000_000, output: 0.80 / 1_000_000 },
  ],
};

const warnedUnknownModels = new Set<string>();

const FALLBACK_INPUT_TOKENS  = 2000;
const FALLBACK_OUTPUT_TOKENS = 800;

/**
 * Input rates that differ by MODALITY. DashScope bills qwen3.5-omni-flash's AUDIO input at $3.00/M
 * against $0.40/M for text, image and video (list, 2026-11-25) — the flat table above cannot hold that.
 * Read only by `usageToUsd` (the usage ledger); `calculateCost` keeps its one-rate behaviour.
 */
const AUDIO_INPUT_RATE: Record<string, number> = {
  "qwen3.5-omni-flash": 3.0 / 1_000_000,
};

/**
 * Input rates on an implicit context-cache HIT ($/token), per model. Source: docs/engine/QWEN-CAPABILITIES.md
 * ("Cache-hit prices", read 2026-12-10 from the provider's International pages: the price page for
 * qwen3.8-omni-flash, the model page for qwen3.8-flash). A model with no published rate is absent, qwen4-max
 * included (its hit price is console-only): its cached tokens are billed at the full input rate, never at a
 * guessed discount.
 */
const CACHED_INPUT_RATE: Record<string, number> = {
  "qwen3.8-omni-flash": 0.016 / 1_000_000,
  "qwen3.8-flash":      0.016 / 1_000_000,
};

/** The rates for one call: the band its input falls in, else the flat row; undefined when unknown. */
function ratesFor(model: string, inputTokens: number): { input: number; output: number } | undefined {
  return TIERED_PRICING[model]?.find((t) => inputTokens <= t.maxInputTokens) ?? PRICING[model];
}

/** The `usage` object DashScope returns (OpenAI shape, plus the modality split and cache hits). */
export interface QwenUsage {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  prompt_tokens_details?: { audio_tokens?: number | null; cached_tokens?: number | null } | null;
}

export interface UsageCost {
  usd: number;
  inputTokens: number;
  outputTokens: number;
  audioInputTokens: number;
  /** Input tokens DashScope served from its context cache (billed at the hit rate when published). */
  cachedInputTokens: number;
  /** True when the tokens or the model's rate were guessed rather than reported. */
  estimated: boolean;
}

/**
 * One call's cost in US DOLLARS, for the usage ledger. Never throws. Missing usage falls back to the
 * same token guesses `calculateCost` uses, and an unknown model to qwen3.6-flash's rate — both marked
 * `estimated`, so the ledger can say how much of the spend was guessed.
 */
export function usageToUsd(model: string, usage: QwenUsage | null | undefined): UsageCost {
  const reported = usage?.prompt_tokens != null && usage?.completion_tokens != null;
  const inputTokens = usage?.prompt_tokens ?? FALLBACK_INPUT_TOKENS;
  const outputTokens = usage?.completion_tokens ?? FALLBACK_OUTPUT_TOKENS;
  const audioInputTokens = Math.min(usage?.prompt_tokens_details?.audio_tokens ?? 0, inputTokens);
  const cachedInputTokens = Math.min(usage?.prompt_tokens_details?.cached_tokens ?? 0, inputTokens - audioInputTokens);
  const known = ratesFor(model, inputTokens);
  const rates = known ?? PRICING["qwen3.6-flash"]!;
  const audioRate = AUDIO_INPUT_RATE[model] ?? rates.input;
  const cachedRate = CACHED_INPUT_RATE[model] ?? rates.input;
  const usd =
    (inputTokens - audioInputTokens - cachedInputTokens) * rates.input +
    cachedInputTokens * cachedRate +
    audioInputTokens * audioRate +
    outputTokens * rates.output;
  return { usd, inputTokens, outputTokens, audioInputTokens, cachedInputTokens, estimated: !reported || !known };
}

export function calculateCost(
  model: string,
  usage: { prompt_tokens?: number; completion_tokens?: number } | undefined,
): number {
  const input  = usage?.prompt_tokens     ?? FALLBACK_INPUT_TOKENS;
  const output = usage?.completion_tokens ?? FALLBACK_OUTPUT_TOKENS;
  // Banded models resolve FIRST — they are priced but absent from PRICING, so checking the flat
  // table alone would both mis-rate them and fire the unknown-model warning on the platform's
  // own default model.
  const knownRates = ratesFor(model, input);
  if (!knownRates && !warnedUnknownModels.has(model)) {
    warnedUnknownModels.add(model);
    log.warn("Unknown Qwen model — using qwen3.6-flash pricing as safe default", { model });
  }
  const rates = knownRates ?? PRICING["qwen3.6-flash"]!;
  return (input * rates.input + output * rates.output) * 100; // cents
}

export function _resetCostWarnedModelsForTest(): void {
  warnedUnknownModels.clear();
}
