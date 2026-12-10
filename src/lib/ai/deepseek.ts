/**
 * Qwen AI client for strategy analysis and content recommendations.
 * Replaces the former DeepSeek client — same public API, same return types.
 * Model: QWEN_REASONING_MODEL (qwen3.7-flash) via DashScope International (OpenAI-compatible).
 */

import OpenAI from "openai";
import type { ZodType } from "zod";
import {
  StrategyAnalysisSchema,
  RecommendationsSchema,
  type StrategyAnalysis,
  type Recommendations,
  type CompetitorContext,
} from "./types";
import { buildStrategyPrompt, buildRecommendationsPrompt } from "./prompts";
import { stripModelOutput } from "../engine/utils/strip";
import { roleModel } from "../engine/qwen/roles";
import type { QwenParams } from "../engine/qwen/creative";
import { recordQwenUsage } from "../billing/cost-ledger";
import { meteredFetch } from "../engine/qwen/metered-fetch";

const DASHSCOPE_ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
// Single source of truth — was a divergent `?? "qwen3.6-plus"` literal that drifted
// from the central QWEN_REASONING_MODEL (qwen3.7-flash). Import the constant so it can't.
const model = () => roleModel("intelligence");

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) throw new Error("Missing DASHSCOPE_API_KEY environment variable");
    client = new OpenAI({ apiKey, baseURL: DASHSCOPE_ENDPOINT, fetch: meteredFetch({ onUsage: recordQwenUsage }) });
  }
  return client;
}

// Kept for any callers that imported stripFences from here.
export { stripModelOutput as stripFences };

interface DeepSeekResult<T> {
  analysis: T;
  usage: { prompt_tokens: number; completion_tokens: number };
}

async function callQwen<T>(
  prompt: string,
  schema: ZodType<T>,
): Promise<DeepSeekResult<T>> {
  const ai = getClient();

  for (let attempt = 0; attempt < 2; attempt++) {
    const finalPrompt = attempt === 0
      ? prompt
      : `${prompt}\n\nIMPORTANT: Your previous response was not valid JSON. Respond with ONLY valid JSON, no markdown fences, no explanation.`;

    const params: QwenParams = {
      model: model(),
      messages: [{ role: "user", content: finalPrompt }],
      response_format: { type: "json_object" },
      // Sent explicitly (2026-12-07): the qwen3.5–3.8 series and qwen4-max think when it is missing.
      enable_thinking: false,
    };
    const completion = await ai.chat.completions.create(params);

    const raw     = completion.choices[0]?.message?.content ?? "";
    const cleaned = stripModelOutput(raw);
    const result  = schema.safeParse(JSON.parse(cleaned));

    if (result.success) {
      return {
        analysis: result.data,
        usage: {
          prompt_tokens:     completion.usage?.prompt_tokens     ?? 0,
          completion_tokens: completion.usage?.completion_tokens ?? 0,
        },
      };
    }

    if (attempt === 0) {
      console.warn("Qwen response validation failed, retrying:", result.error.issues.slice(0, 3));
    }
  }

  throw new Error("Qwen response failed Zod validation after 2 attempts");
}

export async function analyzeStrategy(
  ctx: CompetitorContext,
): Promise<DeepSeekResult<StrategyAnalysis>> {
  return callQwen(buildStrategyPrompt(ctx), StrategyAnalysisSchema);
}

export async function generateRecommendations(
  ctx: CompetitorContext,
  strategyHighlights?: string,
  viralPatterns?: string,
): Promise<DeepSeekResult<Recommendations>> {
  return callQwen(buildRecommendationsPrompt(ctx, strategyHighlights, viralPatterns), RecommendationsSchema);
}
