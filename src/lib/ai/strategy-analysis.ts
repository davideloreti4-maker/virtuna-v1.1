/**
 * Qwen client for strategy analysis and content recommendations (competitor
 * intelligence), on the registry's `intelligence` role through the shared DashScope client
 * (`getQwenClient`). The file was ai/deepseek.ts until 2026-12-10; no DeepSeek model runs here.
 */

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
import { getQwenClient } from "../engine/qwen/client";
import { roleModel } from "../engine/qwen/roles";
import type { QwenParams } from "../engine/qwen/creative";

// Kept for any callers that imported stripFences from here.
export { stripModelOutput as stripFences };

interface DeepSeekResult<T> {
  analysis: T;
  usage: { prompt_tokens: number; completion_tokens: number };
}

/** The reply as JSON, or undefined when it is not JSON (the caller asks once more). */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function callQwen<T>(prompt: string, schema: ZodType<T>): Promise<DeepSeekResult<T>> {
  // The one DashScope client: metered, and a 429/5xx is retried once under the meter (client.ts).
  const ai = getQwenClient();

  for (let attempt = 0; attempt < 2; attempt++) {
    const finalPrompt = attempt === 0
      ? prompt
      : `${prompt}\n\nIMPORTANT: Your previous response was not valid JSON. Respond with ONLY valid JSON, no markdown fences, no explanation.`;

    const params: QwenParams = {
      model: roleModel("intelligence"),
      messages: [{ role: "user", content: finalPrompt }],
      response_format: { type: "json_object" },
      // Sent explicitly (2026-12-07): the qwen3.5–3.8 series and qwen4-max think when it is missing.
      enable_thinking: false,
    };
    const completion = await ai.chat.completions.create(params);

    const raw    = completion.choices[0]?.message?.content ?? "";
    const json   = parseJson(stripModelOutput(raw));
    const result = schema.safeParse(json);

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
      // JSON.parse never yields undefined, so undefined here means the reply was not JSON at all.
      if (json === undefined) console.warn("Qwen reply was not JSON, retrying:", raw.slice(0, 120));
      else console.warn("Qwen response validation failed, retrying:", result.error.issues.slice(0, 3));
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
