/**
 * The text analysis of a run with no video to watch (text mode, or a link whose video could not be
 * read): the five craft factors from the words alone. Lifted verbatim from pipeline.ts so the
 * platform can be named (spec 2026-12-07 §2-D); the TikTok messages are byte-identical to the
 * inline ones they replace (guard: __tests__/platform-prompts.test.ts).
 */
import type { VideoPlatform } from "@/lib/platform/video-link";
import { PLATFORM_FRAME, withArticle } from "./platform-frame";

export function textAnalysisMessages(
  contentText: string | undefined,
  platform: VideoPlatform = "tiktok",
): [{ role: "system"; content: string }, { role: "user"; content: string }] {
  const feed = PLATFORM_FRAME[platform].feed;
  return [
    { role: "system", content: `You are ${withArticle(feed)} content analyst. Analyze the provided content and return a JSON object with fields: factors (array of 5 with name, score 0-10, rationale, improvement_tip), overall_impression (string), content_summary (string). Factor names must be exactly: Scroll-Stop Power, Completion Pull, Rewatch Potential, Share Trigger, Emotional Charge.` },
    { role: "user", content: `Analyze this ${feed} content:\n\n${contentText ?? "(no text provided)"}` },
  ];
}
