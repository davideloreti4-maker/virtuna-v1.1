/**
 * Qwen client for viral video explanation and hashtag gap analysis (competitor
 * intelligence), on the registry's `intelligence` role through the shared DashScope client
 * (`getQwenClient`). The file was ai/gemini.ts until 2026-12-10; no Gemini model runs here.
 */

import type { ZodType } from "zod";
import {
  ViralExplanationSchema,
  HashtagGapSchema,
  type ViralExplanation,
  type HashtagGap,
  type ViralVideoInput,
} from "./types";
import { buildViralPrompt, buildHashtagGapPrompt } from "./prompts";
import { stripModelOutput } from "../engine/utils/strip";
import { getQwenClient } from "../engine/qwen/client";
import { roleModel } from "../engine/qwen/roles";
import type { QwenParams } from "../engine/qwen/creative";

interface GeminiResult<T> {
  analysis: T;
  usage: { prompt_tokens: number; completion_tokens: number };
}

async function callQwen<T>(
  prompt: string,
  schema: ZodType<T>,
): Promise<GeminiResult<T>> {
  // The one DashScope client: metered, and a 429/5xx is retried once under the meter (client.ts).
  const ai = getQwenClient();

  const params: QwenParams = {
    model: roleModel("intelligence"),
    messages: [{ role: "user", content: prompt }],
    response_format: { type: "json_object" },
    // Sent explicitly (2026-12-07): the qwen3.5–3.8 series and qwen4-max think when it is missing.
    enable_thinking: false,
  };
  const completion = await ai.chat.completions.create(params);

  const raw     = completion.choices[0]?.message?.content ?? "";
  const cleaned = stripModelOutput(raw);
  const parsed  = JSON.parse(cleaned);

  const result = schema.safeParse(parsed);
  if (!result.success) {
    console.error("Qwen response validation failed:", result.error.issues.slice(0, 3));
    throw new Error("Qwen response failed Zod validation");
  }

  return {
    analysis: result.data,
    usage: {
      prompt_tokens:      completion.usage?.prompt_tokens     ?? 0,
      completion_tokens:  completion.usage?.completion_tokens ?? 0,
    },
  };
}

export async function explainViralVideos(
  handle: string,
  avgViews: number,
  viralVideos: ViralVideoInput[],
): Promise<GeminiResult<ViralExplanation>> {
  return callQwen(buildViralPrompt(handle, avgViews, viralVideos), ViralExplanationSchema);
}

export async function analyzeHashtagGap(
  handle: string,
  competitorOnly: { tag: string; count: number }[],
  userOnly: { tag: string; count: number }[],
  shared: { tag: string; competitorCount: number; userCount: number }[],
): Promise<GeminiResult<HashtagGap>> {
  return callQwen(buildHashtagGapPrompt(handle, competitorOnly, userOnly, shared), HashtagGapSchema);
}
