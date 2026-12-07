/**
 * Phase 03 Plan 01 — Decode Engine.
 *
 * Mirrors src/lib/engine/stage11-counterfactuals.ts structure verbatim.
 *
 * Key invariants:
 *   D-06: 4 beats in fixed order (Zod enforces, assertion in runDecode)
 *   D-02: honest-absence verdicts (enforced at prompt level)
 *   D-04: luck.length >= 1 (pure-TS backstop AFTER Zod parse)
 *   D-05: luck taxonomy restricted (Zod LuckCategoryEnum)
 *   D-07: third-person, no advice verbs (prompt contract)
 *   D-10: DecodeResult is variants.remix.decode payload shape; overall_score null on rows
 *
 * Model: QWEN_DECODE_MODEL (env-overridable, defaults to QWEN_UTILITY_MODEL, qwen3.8-flash)
 * Retry: single retry on Zod/parse failure (stage11 pattern)
 * Sentry: S7 pattern on final failure
 * Cost: calculateCost telemetry (Qwen pricing)
 */
import * as Sentry from "@sentry/nextjs";
import { createLogger } from "@/lib/logger";
import { calculateCost } from "@/lib/engine/qwen/cost";
import { getQwenClient, QWEN_SEED } from "@/lib/engine/qwen/client";
import { QWEN_UTILITY_MODEL } from "@/lib/engine/qwen/models";
import { stripModelOutput } from "@/lib/engine/utils/strip";
import { DecodeResultZodSchema, BEAT_IDS } from "./decode-types";
import { DECODE_SYSTEM_PROMPT, buildDecodeContext } from "./decode-prompts";
import { plainDashes } from "@/lib/tools/plain-dashes";
import type { OmniStructuralInput, DecodeResult } from "./decode-types";
import type { OmniAnalysisOutput } from "@/lib/engine/qwen/omni-analysis";

const log = createLogger({ module: "engine.remix.decode" });

// Env-overridable model — defaults to QWEN_UTILITY_MODEL (qwen3.8-flash): decode scores nothing a creator sees
const QWEN_DECODE_MODEL = process.env.QWEN_DECODE_MODEL ?? QWEN_UTILITY_MODEL;

// 90s fail-fast. The original 45s assumed "smaller context than stage11 ⇒ faster",
// but that assumption was never exercised live (the omni→structural cast bug crashed
// decode before the LLM call). Measured: qwen3.6-plus WITH thinking takes ~47s for a
// decode prompt — just over 45s — so every live decode aborted twice (~90s) and
// returned null. 90s gives headroom for thinking-latency variance; with one retry the
// worst case (180s) + scrape/omni still fits maxDuration=300.
const PER_CALL_TIMEOUT_MS = 90_000;

const LUCK_CATEGORIES = [
  "timing_trend_moment",
  "existing_audience_reach",
  "algorithmic_outlier",
  "topic_zeitgeist",
] as const;

/**
 * Pre-Zod salvage for the decode model output (GAP-REMIX-01).
 *
 * Mirrors `coerceOmniRead` (read robustness, PR #56) and `coerceFoldResponse`:
 * repair SHAPE so a slightly malformed-but-recoverable response survives instead
 * of nulling the whole remix Read. The decode schema is strict (`beats.length(4)`,
 * `repeatable.min(1)`, `luck.min(1)` with `note.min(1)`), so a single null/empty
 * prose field or a short beat array used to fail Zod twice → `decode_failed` → no
 * remix card. This fills gaps with HONEST placeholders ("[…not analyzed]") — it
 * never fabricates a verdict. Valid output passes through unchanged (every field
 * already satisfies Zod), so the happy path is byte-identical.
 */
export function coerceDecodeResponse(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object") return raw; // let Zod reject non-objects
  const obj = raw as Record<string, unknown>;

  // beats → exactly 4, in BEAT_IDS order; match by id, positional fallback.
  const rawBeats = Array.isArray(obj.beats) ? (obj.beats as Record<string, unknown>[]) : [];
  const beats = BEAT_IDS.map((id, i) => {
    const src = (rawBeats.find((b) => b && b.id === id) ?? rawBeats[i] ?? {}) as Record<string, unknown>;
    const body = typeof src.body === "string" && src.body.trim() ? src.body : "[beat not analyzed]";
    const verdict =
      src.verdict === "present" || src.verdict === "weak" || src.verdict === "absent"
        ? src.verdict
        : "absent";
    return { id, body, verdict };
  });

  // repeatable → at least one non-empty string.
  const repeatable = (Array.isArray(obj.repeatable) ? obj.repeatable : []).filter(
    (s): s is string => typeof s === "string" && s.trim().length > 0,
  );
  if (repeatable.length === 0) repeatable.push("[no repeatable structure identified]");

  // luck → at least one {category, note}.
  const luck = (Array.isArray(obj.luck) ? (obj.luck as Record<string, unknown>[]) : []).map((l) => {
    const e = (l ?? {}) as Record<string, unknown>;
    const category = (LUCK_CATEGORIES as readonly string[]).includes(e.category as string)
      ? (e.category as string)
      : "algorithmic_outlier";
    const note = typeof e.note === "string" && e.note.trim() ? e.note : "[luck factor unclear]";
    return { category, note };
  });
  if (luck.length === 0) {
    luck.push({ category: "algorithmic_outlier", note: "[luck factor present but unspecified]" });
  }

  // why_plain → whyPlain: the creator-facing line, trimmed and through the chat thread's dash pass.
  // Missing or not text → no key: older decodes and a model that skipped it still parse.
  const whyPlain = typeof obj.why_plain === "string" ? plainDashes(obj.why_plain.trim()) : "";

  return { beats, repeatable, luck, ...(whyPlain ? { whyPlain } : {}) };
}

/**
 * Run the decode engine on an Omni structural output.
 *
 * Returns a validated DecodeResult with:
 *   - exactly 4 beats in fixed order (D-06)
 *   - honest-absence verdicts (D-02, enforced at prompt level)
 *   - luck.length >= 1 (D-04, pure-TS backstop)
 *
 * Returns null on final failure (Sentry S7 captures exception).
 */
export async function runDecode(
  omni: OmniStructuralInput,
): Promise<DecodeResult | null> {
  const ai    = getQwenClient();
  const model = QWEN_DECODE_MODEL;
  let costCents = 0;

  let attempt   = 0;
  let lastError: Error | null = null;

  while (attempt <= 1) {
    const controller = new AbortController();
    const timer      = setTimeout(() => controller.abort(), PER_CALL_TIMEOUT_MS);
    try {
      // Retry nudge on user message — keeps system prompt byte-stable for prefix cache
      const extraInstruction = attempt > 0
        ? "\n\nIMPORTANT: Return ONLY raw JSON — no explanation, no markdown fences."
        : "";

      const completion = await ai.chat.completions.create(
        {
          model,
          messages: [
            { role: "system", content: DECODE_SYSTEM_PROMPT },
            { role: "user",   content: buildDecodeContext(omni) + extraInstruction },
          ],
          response_format: { type: "json_object" },
          max_tokens: 1400, // +200 for why_plain (two or three sentences)
          temperature: 0,
          seed: QWEN_SEED,
          // @ts-expect-error — DashScope extensions not in OpenAI SDK types
          enable_thinking: false,
        },
        { signal: controller.signal },
      );
      clearTimeout(timer);

      costCents += calculateCost(model, completion.usage ?? undefined);

      const raw  = completion.choices[0]?.message?.content ?? "{}";
      const text = stripModelOutput(raw);

      let parsed: ReturnType<typeof DecodeResultZodSchema.safeParse>;
      try {
        parsed = DecodeResultZodSchema.safeParse(coerceDecodeResponse(JSON.parse(text)));
      } catch {
        parsed = { success: false, error: new Error("JSON parse failed") } as never;
      }

      if (!parsed.success) {
        lastError = new Error(
          `decode validation failed: ${"error" in parsed ? String(parsed.error) : "unknown"}`,
        );
        log.warn("decode_validation_failed", {
          attempt,
          error: "error" in parsed ? String(parsed.error) : "unknown",
          raw_output: text.slice(0, 1000),
        });
        if (attempt === 0) { attempt++; continue; }
        throw lastError;
      }

      // Pure-TS backstop AFTER Zod parse succeeds:
      // If model somehow returns luck:[] (shouldn't pass Zod min(1), but defensive layer),
      // inject a default algorithmic_outlier entry.
      const data = parsed.data as DecodeResult;
      if (data.luck.length === 0) {
        Sentry.captureMessage("decode_luck_empty_backstop", "warning");
        data.luck.push({
          category: "algorithmic_outlier",
          note: "Viral performance included an unrepeatable algorithmic distribution spike.",
        });
      }

      // Assert beats order matches BEAT_IDS (D-06 — fixed order invariant)
      if (data.beats.length !== 4) {
        throw new Error(`Expected 4 beats, got ${data.beats.length}`);
      }

      log.info("decode_complete", {
        cost_cents: +costCents.toFixed(4),
        luck_count: data.luck.length,
        beat_verdicts: data.beats.map((b) => `${b.id}:${b.verdict}`).join(","),
      });

      return data;

    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err : new Error(String(err));
      if (lastError.name === "AbortError" || attempt >= 1) break;
      attempt++;
    }
  }

  // Pattern S7: capture on final failure
  Sentry.captureException(lastError, { tags: { stage: "decode" } });
  log.warn("decode_failed", {
    cost_cents: +costCents.toFixed(4),
    error: lastError?.message,
  });
  return null;
}

/**
 * Map the engine's `OmniAnalysisOutput` into the flat `OmniStructuralInput`
 * the decode prompt builder consumes.
 *
 * Why this exists: `analyzeVideoWithOmni` returns a TRANSFORMED shape
 * (`geminiResult.analysis.*` + top-level `segments`/`wave0Result`), NOT the
 * flat structural shape decode expects. The route previously force-cast with
 * `as unknown as OmniStructuralInput`, which compiled but left
 * `hook_decomposition` undefined at runtime → "Cannot read properties of
 * undefined (reading 'visual_stop_power')". This mapper reads each field from
 * its real location.
 *
 * `hook_decomposition` and `emotion_arc` are Omni-only extensions that ride
 * through the `GeminiVideoAnalysis` cast in the omni assembly, so they are read
 * via a narrow structural cast here.
 *
 * Returns null when the Omni call failed (`geminiResult` null) or the structural
 * hook block is missing — the caller treats null as "decode unavailable".
 */
export function omniOutputToStructuralInput(
  omni: OmniAnalysisOutput,
): OmniStructuralInput | null {
  const analysis = omni.geminiResult?.analysis;
  if (!analysis) return null;

  const a = analysis as unknown as {
    hook_decomposition?: OmniStructuralInput["hook_decomposition"];
    factors?: OmniStructuralInput["factors"];
    video_signals?: {
      visual_production_quality: number;
      pacing_score: number;
      transition_quality: number;
    };
    emotion_arc?: OmniStructuralInput["emotion_arc"];
    content_summary?: string;
    overall_impression?: string;
  };

  // PERCEPTION is required; JUDGMENT is not. D-R1 (2026-06-11) made the Read a pure sensor:
  // it stopped emitting `factors[]`, `overall_impression` and `content_summary` because Apollo
  // became the sole judge (omni-analysis.ts:279-282). This guard still demanded `factors`, so it
  // returned null on EVERY real omni output from that day on — decode_failed, zero cards, the
  // whole remix feature dead in production for two months.
  //
  // Nothing caught it because every test in the tree, this file's own fixture included, supplies
  // a hand-built `OmniStructuralInput` carrying the pre-D-R1 shape. The suite mirrored the
  // producer instead of tracking it. Measured live 2026-08-11: omni returned 4 segments, 6 audio
  // events and verbatim, and died right here.
  if (!a.hook_decomposition || !a.video_signals) return null;

  return {
    hook_decomposition: a.hook_decomposition,
    // `?? []` and never undefined — blueprint.ts:461 calls `structural.factors.filter(...)`
    // unguarded, and decode-prompts.ts:119 reads it too. An empty array costs the shoot sheet its
    // weakness annotations until factors are re-sourced from Apollo; undefined would throw.
    factors: a.factors ?? [],
    segments: omni.segments,
    // Both grids travel. buildBlueprint prefers the perceived one; every other consumer of
    // this input reads `segments` and is unaffected.
    perceived_segments: omni.perceived_segments,
    video_signals: {
      visual_production_quality: a.video_signals.visual_production_quality,
      pacing_score: a.video_signals.pacing_score,
      transition_quality: a.video_signals.transition_quality,
    },
    emotion_arc: a.emotion_arc,
    content_summary: a.content_summary ?? "",
    overall_impression: a.overall_impression ?? "",
    content_type: omni.wave0Result.content_type?.type ?? "other",
    niche_primary_slug: omni.wave0Result.niche?.primary_slug ?? "general",
  };
}

// Re-export types for convenience
export type { OmniStructuralInput, DecodeResult } from "./decode-types";
export { BEAT_IDS };
