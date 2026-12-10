import OpenAI from "openai";

import { recordQwenUsage } from "@/lib/billing/cost-ledger";
import { createLogger } from "@/lib/logger";

import { meteredFetch } from "./metered-fetch";
import { retryingFetch } from "./retrying-fetch";
import { legacyModelEnvSet } from "./roles";

const log = createLogger({ module: "engine.qwen.client" });

export const DASHSCOPE_ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";

let client: OpenAI | null = null;

/**
 * The one DashScope client. It names no model: every call site asks `roleModel(role)` from roles.ts,
 * which is also the record of which model each role runs and why. Rollback lever for one role:
 * `QWEN_ROLE_<ROLE>=<allowed model>` (roles.ts). The old per-call env vars (QWEN_REASONING_MODEL and
 * the rest) are no longer read; if one is still set, the first client build says so once.
 */
export function getQwenClient(): OpenAI {
  if (!client) {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) throw new Error("Missing DASHSCOPE_API_KEY environment variable");
    const retired = legacyModelEnvSet();
    if (retired.length > 0) {
      log.warn("retired model env vars are set and ignored; use QWEN_ROLE_<ROLE> (roles.ts)", { retired });
    }
    // maxRetries:0 — the SDK never retries; `retryingFetch` retries a 429/5xx once, under the meter
    // (retrying-fetch.ts). Stage loops still retry any error on top (e.g. the Apollo judge,
    // apollo-judge.ts), so a refused call can reach 2 tries × the stage's attempts. (Audit A2.)
    // fetch: every call through this client lands in the usage ledger (metered-fetch.ts); a refused
    // try is not metered, the call that answers is, once.
    client = new OpenAI({
      apiKey,
      baseURL: DASHSCOPE_ENDPOINT,
      maxRetries: 0,
      fetch: meteredFetch({ base: retryingFetch(), onUsage: recordQwenUsage }),
    });
  }
  return client;
}

/**
 * Fixed sampling seed for all scoring-critical LLM calls, paired with `temperature: 0`.
 *
 * ⚠️ THESE DO NOT MAKE THE ENGINE REPRODUCIBLE. This docstring used to claim they did — "the same
 * input yields the same score run-to-run… the precondition for a trustworthy eval/weight-fit
 * number" — and every determinism assumption downstream inherited that claim. It is false on
 * DashScope, measured 2026-08-12 on byte-identical frozen inputs:
 *
 *   generateAdaptConcepts   9 runs  → 9 distinct outputs   (scripts/probe-adapt-determinism.ts)
 *   pipeline.ts read call  24 runs  → 6 distinct score vectors, gemini_score 70-76
 *                                                          (scripts/probe-scorer-determinism.ts)
 *   Apollo (the real scorer) 36 runs → composite 81-84 (Δ3), behavioral 70-74 (Δ4)
 *                                                          (scripts/probe-apollo-determinism.ts)
 *
 * Greedy decoding still NARROWS the distribution, which is why these stay set — but they bound
 * nothing, and no prompt wording bounds a sampler either. Treat them as a variance reducer, never
 * as a guarantee, and never clear a gate on this path with a single run: sample N, report a rate.
 *
 * 🔢 THE NUMBER THAT MATTERS FOR EVAL: `overall_score` in text mode is
 * `behavioral·w + apollo·w`, and BOTH terms come from one Apollo call (aggregator.ts:928, :859,
 * :879), so Apollo's Δ4 is the whole jitter. **An eval or weight-fit delta under ~4 points on the
 * 0-100 scale is sampling noise, not signal**, and with bucket cuts at 70/30 a row within ~4
 * points of a cut can change bucket between identical runs. The span held identical across
 * batches of 12 and 24 runs, so it is a stable estimate rather than one still growing with n.
 *
 * Apollo drifts far LESS than the read, and that is a design worth copying: its dimensions are
 * quantized to fixed band anchors (strong→85 / mid→50 / weak→20, apollo-judge.ts) and the
 * composite is a post-parse rubric-sum rather than a model-emitted number (F26, apollo-judge.ts).
 * A quantized score must flip a whole band to move; a free-form 0-10 factor only has to waver.
 * When a number here needs to be stable, quantize it — do not ask the model more firmly.
 *
 * NOT measured: the video path (`0.5·apollo + 0.5·fold_audience`, aggregator.ts:926). Eval is
 * text-mode only (eval-runner.ts:116-123), so this does not affect eval numbers — but it is what
 * production scores on.
 */
export const QWEN_SEED = 7;
