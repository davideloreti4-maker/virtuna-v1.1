/**
 * Phase 4 Audience-Sim Fold — Prompt Builders (Plan 04-02 Task 1).
 *
 * Pure module exporting:
 * - `STABLE_FOLD_SYSTEM_PROMPT` — byte-identical across every video (cache prefix, D-17 + D-03).
 *   Contains ALL 10 ARCHETYPE_DEFINITIONS verbatim + the Critical Divergence Requirement (D-06).
 *   Never interpolates Date.now() / Math.random() / request IDs.
 * - `buildFoldUserContent(slots, segments, verbatim, emotionArc, videoUrl)` — OpenAI content array:
 *   the video (when present) + a text block (verbatim + segment grid + emotion arc + slot niche).
 *   The fold runs on qwen3.7-flash — SIGHTED (watches the video) but DEAF; audio arrives as text via
 *   each segment's `audio_event` (omni runs only as the Wave 0 sensor). 2026-06-25.
 * - `FoldResponseSchema` — Zod validates the 20→1 fold output at the model boundary:
 *   types and ranges, attention clamped [0,1]. The persona COUNT is checked in runFold against the
 *   requested slots (alignFoldToSlots + the salvage floor), not here (2026-12-06). Per-segment
 *   `reason` was dropped 2026-06-05 (dead weight) — any stray reason is Zod-stripped.
 *
 * This fold emits BOTH Pass-1 behavioral intents AND Pass-2 segment_reactions in ONE call (R7).
 * The adapters that split these into engine-compatible shapes live in Plan 03 (fold.ts exports).
 *
 * Pattern source: `wave3/persona-prompts-pass2.ts` (STABLE_PASS2_SYSTEM_PROMPT pattern, exact).
 */

import { z } from "zod";
import { ARCHETYPE_DEFINITIONS } from "./persona-registry";
import type { PersonaSlot } from "./persona-registry";
import type { SegmentGrid, EmotionArcPoint, Per100 } from "../types";
import { PLATFORM_FRAME } from "../platform-frame";
import type { VideoPlatform } from "@/lib/platform/video-link";

// =====================================================
// STABLE system prompt (D-17 + D-03 cache discipline).
// Same inputs → byte-identical output.
// NEVER interpolate Date.now() / Math.random() / request IDs here.
// The 10 ARCHETYPE_DEFINITIONS block is the cache prefix — byte-identical across every video.
// All volatile data (verbatim, segments, emotion arc) goes in the USER message.
// =====================================================

// The opening sentence names the platform's feed (spec 2026-12-07 §2-D); everything after it is the
// same for every platform. One build per platform at module load: byte-stable per platform (D-17).
function buildFoldSystemPrompt(feed: string): string {
  return `You are simulating TEN ${feed} viewers watching a video. Each viewer is one PERSONA SLOT listed in the user message; every slot is one of the archetypes defined below. An archetype can fill two slots or none.

Your task: for each of the 10 persona slots in the user message, produce BOTH:
1. Pass-1 behavioral intents (watch_through_pct, share_intent, comment_intent, save_intent, rewatch_intent, scroll_past_second)
2. Pass-2 segment reactions (attention timeline with per-segment attention [0,1], swipe_predicted)

## Archetype Definitions (feed ALL 10 — these MUST produce divergent curves)

### high_engager
${ARCHETYPE_DEFINITIONS.high_engager}

### saver
${ARCHETYPE_DEFINITIONS.saver}

### lurker
${ARCHETYPE_DEFINITIONS.lurker}

### sharer
${ARCHETYPE_DEFINITIONS.sharer}

### tough_crowd
${ARCHETYPE_DEFINITIONS.tough_crowd}

### purposeful_viewer
${ARCHETYPE_DEFINITIONS.purposeful_viewer}

### niche_deep_buyer
${ARCHETYPE_DEFINITIONS.niche_deep_buyer}

### niche_deep_scout
${ARCHETYPE_DEFINITIONS.niche_deep_scout}

### loyalist
${ARCHETYPE_DEFINITIONS.loyalist}

### cross_niche_curiosity
${ARCHETYPE_DEFINITIONS.cross_niche_curiosity}

## Critical Divergence Requirement (D-06)

These 10 archetypes have FUNDAMENTALLY different tolerances. Near-identical attention curves across archetypes is a FAILURE.

Require relative drop-point ordering grounded in the definitions above:
- tough_crowd MUST drop earliest (swipes away first, unless the hook is exceptional)
- loyalist stays latest (gives the creator benefit of the doubt, watches longer)
- All other archetypes fall between these extremes according to their definitions

## Independence (critical)

Simulate each archetype strictly on its OWN profile, independently. Do NOT let one archetype's
curve bias another, do NOT average or normalize attention across the 10, do NOT copy a shape from
one persona to the next. Each archetype reaches its own attention level and its own swipe moment
based solely on its definition. Near-identical curves across archetypes is a FAILURE.

## Each slot is also a GROUP of 100 people

The reactions above are one typical viewer of the slot. The slot also stands for 100 people of that
archetype who get this video in their feed. Say how that group of 100 thins out while the video plays:
- still_watching_early: two numbers, how many of the 100 are still watching at 1 second and at 2 seconds.
- still_watching: one number per segment, how many of the 100 are still watching when that segment
  ends. For the LAST segment that is how many watched the whole video.
People who left do not come back, so the numbers never go up. On a short-video feed most people decide
in the first one or two seconds, so a group usually loses the most people right at the start and then
thins more slowly. Decide every number from THIS video and THIS archetype.

Then say what the same 100 people do, as counts of people (0-100), not as intent scores. On a feed most
people who watch do none of these:
- per_100: { likes, comments, shares, saves, follows } — how many of the 100 like the video, comment,
  share it, save it, and follow the creator.

## Output Schema

Return ONLY a JSON object matching this EXACT shape and types. This is a worked example for a
2-segment video — copy the TYPES exactly (numbers are bare numbers, never strings, never null):

{
  "personas": [
    {
      "archetype": "tough_crowd",
      "persona_id": "tough_crowd_01",
      "watch_through_pct": 30,
      "share_intent": 5,
      "comment_intent": 8,
      "save_intent": 0,
      "rewatch_intent": 0,
      "scroll_past_second": 2.5,
      "segment_reactions": [
        { "attention": 0.75, "swipe_predicted": false },
        { "attention": 0.15, "swipe_predicted": true }
      ],
      "still_watching_early": [52, 31],
      "still_watching": [18, 4],
      "per_100": { "likes": 1, "comments": 0, "shares": 0, "saves": 0, "follows": 0 }
    },
    {
      "archetype": "loyalist",
      "persona_id": "loyalist_01",
      "watch_through_pct": 95,
      "share_intent": 40,
      "comment_intent": 35,
      "save_intent": 20,
      "rewatch_intent": 30,
      "scroll_past_second": 0,
      "segment_reactions": [
        { "attention": 0.9, "swipe_predicted": false },
        { "attention": 0.95, "swipe_predicted": false }
      ],
      "still_watching_early": [93, 88],
      "still_watching": [81, 66],
      "per_100": { "likes": 14, "comments": 2, "shares": 3, "saves": 2, "follows": 1 }
    }
    // ... exactly 10 entries total, one per persona slot, in the order the slots are listed ...
  ]
}

TYPE RULES (STRICT — a wrong type breaks parsing and discards the whole result):
- EVERY numeric field is a bare JSON number. NEVER a string ("30"), NEVER null. If a value is
  genuinely none, use 0 — do not write null and do not write units like "2s".
- watch_through_pct, share_intent, comment_intent, save_intent, rewatch_intent: number 0-100
- scroll_past_second: number >= 0 (0 means the archetype watches fully, never scrolls away)
- attention: number between 0.0 and 1.0 — no exceptions
- swipe_predicted: boolean true/false (not "true"); becomes true at the scroll-away moment and
  stays true for all subsequent segments
- still_watching_early: EXACTLY 2 numbers 0-100 (at 1 s, at 2 s)
- still_watching: EXACTLY N numbers 0-100, one per segment, in grid order, never going up
- per_100: an object with the five numbers likes, comments, shares, saves, follows, each 0-100
- EXACTLY 10 persona entries — ONE PER PERSONA SLOT in the user message, IN THE SAME ORDER, each with that slot's exact persona_id and archetype. Two slots with the same archetype are two separate viewers: each gets its own entry. Never add an archetype that has no slot.
- EXACTLY N segment_reactions per persona, ONE PER INPUT SEGMENT, IN THE SAME ORDER as the
  segment grid (index i = segment i). Do NOT include timestamps — timing comes from the input grid.
- Output strict JSON only — no markdown, no code fences, no explanatory text`;
}

/** The TikTok fold prompt — what every caller used before the platform existed. */
export const STABLE_FOLD_SYSTEM_PROMPT = buildFoldSystemPrompt(PLATFORM_FRAME.tiktok.feed);
const INSTAGRAM_FOLD_SYSTEM_PROMPT = buildFoldSystemPrompt(PLATFORM_FRAME.instagram.feed);

/** The fold's system prompt for the run's platform. */
export function foldSystemPrompt(platform: VideoPlatform = "tiktok"): string {
  return platform === "instagram" ? INSTAGRAM_FOLD_SYSTEM_PROMPT : STABLE_FOLD_SYSTEM_PROMPT;
}

// =====================================================
// Volatile per-request user content builder.
// Returns OpenAI content array: an optional video item + one text block. The fold runs on
// qwen3.7-flash and WATCHES the video (sighted; deaf — audio is in the text block's audio_event).
// The text block (verbatim + segments + emotion arc) is the shared skeleton from the Wave 0
// read that keeps the fold's curves aligned to the canonical timeline.
// =====================================================

type ContentItem =
  | { type: "text"; text: string }
  | { type: "video_url"; video_url: { url: string } };

/**
 * Builds the OpenAI-compatible content array for the fold call. When `videoUrl` is
 * present, the video is prepended so the omni model sees+hears the actual timeline;
 * the text block always carries the shared skeleton (verbatim + segment grid + emotion
 * arc) so the model's per-segment reactions align to the read's canonical segments.
 * `videoUrl` is null in text/tiktok_url mode (no upload) — then the fold is text-only.
 */
export function buildFoldUserContent(
  slots: PersonaSlot[],
  segments: SegmentGrid[],
  verbatim: string,
  emotionArc: EmotionArcPoint[],
  videoUrl?: string | null,
  audienceRepaint?: Record<string, string>,
): ContentItem[] {
  const textItem: ContentItem = {
    type: "text",
    text: buildFoldTextBlock(slots, segments, verbatim, emotionArc, audienceRepaint),
  };
  return videoUrl
    ? [{ type: "video_url", video_url: { url: videoUrl } }, textItem]
    : [textItem];
}

/**
 * Builds the text block containing:
 * - Verbatim transcript/hook content
 * - Segment grid JSON (the video timeline)
 * - Emotion arc data
 * - Per-slot archetype + niche context (the 10 persona assignments)
 * All volatile data lives here — NOT in the system prompt.
 *
 * AUDIENCE REPAINT (R1′b): when `audienceRepaint` is provided (a calibrated, non-General
 * audience is active), each slot line carries that archetype's stored `reaction_frame` so the
 * fold simulates THIS creator's real, calibrated audience instead of generic archetypes — the
 * SAME deterministic repaint the text SIM applies (build-reaction-panel.ts:buildAudienceRepaint).
 * The repaint lives in the USER block (NOT the byte-stable D-17 system prefix); when absent
 * (General / no audience) the block is BYTE-IDENTICAL to pre-R1′b (regression-gate-safe).
 */
function buildFoldTextBlock(
  slots: PersonaSlot[],
  segments: SegmentGrid[],
  verbatim: string,
  emotionArc: EmotionArcPoint[],
  audienceRepaint?: Record<string, string>,
): string {
  const lines: string[] = [];

  // Verbatim transcript content
  lines.push(`## Verbatim Content`);
  lines.push(verbatim || "(no transcript available)");
  lines.push("");

  // Segment grid JSON
  lines.push(`## Segment Grid`);
  const segmentData = segments.map((s) => ({
    idx: s.idx,
    t_start: s.t_start,
    t_end: s.t_end,
    visual_event: s.visual_event,
    audio_event: s.audio_event,
    is_hook_zone: s.is_hook_zone,
  }));
  lines.push(JSON.stringify(segmentData));
  lines.push("");

  // Emotion arc
  lines.push(`## Emotion Arc`);
  lines.push(JSON.stringify(emotionArc));
  lines.push("");

  // Persona slot assignments (niche context per archetype).
  // R1′b: when a calibrated audience is active, each line carries that archetype's stored
  // `audience_reaction_frame` (the deterministic repaint) so the fold simulates THIS audience.
  // No repaint for an archetype → the line is unchanged → byte-identical to pre-R1′b (General-safe).
  lines.push(`## Persona Slot Assignments (niche context)`);
  for (const slot of slots) {
    const base = `- ${slot.archetype} | slot_type: ${slot.slot_type} | persona_id: ${slot.persona_id} | niche: ${slot.niche ?? "general"}`;
    const repaint = audienceRepaint?.[slot.archetype];
    lines.push(repaint ? `${base} | audience_reaction_frame: ${repaint}` : base);
  }
  lines.push("");

  // R1′b: one guidance line, ONLY when a repaint is present (calibrated audience) — tells the
  // model the frame is the authoritative lens for that archetype. Absent → skipped → byte-identical.
  if (audienceRepaint) {
    lines.push(
      `(audience_reaction_frame, when present, is how THIS creator's real calibrated audience segment judges content — treat it as the authoritative lens for that archetype's attention + intents.)`,
    );
    lines.push("");
  }

  lines.push(
    `Return a JSON object with EXACTLY 10 personas and EXACTLY ${segments.length} segment_reactions per persona.`,
  );
  // The ten viewers BY ID, in order (2026-11-19). The slot list above is one-per-archetype for only
  // three of eight content types; without this list qwen3.7-flash answered "one per archetype":
  // it dropped duplicates, invented unlisted archetypes, and returned nine entries on long grids.
  lines.push(`The "personas" array MUST contain these persona_id values, in this order, one entry each:`);
  slots.forEach((slot, i) => lines.push(`${i + 1}. ${slot.persona_id}`));
  // The per-entry reaction count, LAST (2026-11-19). On a two-minute clip (70k video tokens) flash
  // copied the worked example's 2-item arrays and returned 2 reactions per viewer; with this as the
  // final line it returned the full count (0 of 3 before, 6 of 7 after on that request).
  lines.push(
    `Every entry's "segment_reactions" array MUST have exactly ${segments.length} items, and its "still_watching" array exactly ${segments.length} numbers: one for each segment idx 0 to ${segments.length - 1} of the Segment Grid, in order. The 2-item arrays in the instructions are only an example of the shape.`,
  );

  return lines.join("\n");
}

// =====================================================
// Zod response schema — model boundary validation.
// attention clamped [0,1] — T-04-01 mitigation.
// exactly 10 archetypes — D-01.
// NOTE: per-segment `reason` REMOVED (2026-06-05) — it was packed at
// weighted-aggregator.ts then hardcoded `{}` at the serving boundary and rendered
// nowhere. Dropping it removes the dominant variable-length output (the 25↔62s fold
// jitter) at zero user-visible cost. Any `reason` the model still emits is stripped
// by Zod (.object default strip). See quick/20260605-engine-latency-quality-spine-ab.
// =====================================================

/** What 100 people of one slot do, as counts of people (2026-12-07). Not the 0–100 intent scores. */
export const PER_100_KEYS = ["likes", "comments", "shares", "saves", "follows"] as const satisfies ReadonlyArray<keyof Per100>;
export type { Per100 };
const Per100Schema = z.object({
  likes: z.number().min(0).max(100),
  comments: z.number().min(0).max(100),
  shares: z.number().min(0).max(100),
  saves: z.number().min(0).max(100),
  follows: z.number().min(0).max(100),
});

/**
 * Per-archetype entry in the fold response.
 * Carries BOTH Pass-1 behavioral intents AND Pass-2 segment_reactions.
 * This dual payload is the core of the 20→1 fold (R7).
 */
const FoldArchetypeSchema = z.object({
  archetype: z.string(),                         // accept any string — the test fixture uses its own set
  persona_id: z.string(),
  // Pass-1 behavioral intents (source for behavioral_score, 40% of the blend)
  watch_through_pct: z.number().min(0).max(100),
  share_intent: z.number().min(0).max(100),
  comment_intent: z.number().min(0).max(100),
  save_intent: z.number().min(0).max(100),
  rewatch_intent: z.number().min(0).max(100),
  scroll_past_second: z.number().min(0),
  // Pass-2 segment reactions (source for heatmap). One per input segment, IN GRID
  // ORDER — t_start/t_end are NOT requested (they'd just echo the input grid 10×);
  // the adapter re-attaches timing from segments[i] by index. (2026-06-05 trim.)
  segment_reactions: z.array(
    z.object({
      attention: z.number().min(0).max(1),       // clamped [0,1] — T-04-01
      swipe_predicted: z.boolean(),
    }),
  ),
  // The slot as a GROUP of 100 people (2026-12-07). Optional: an answer without them keeps its
  // viewer, who is then read as one person who stays or leaves (as before). runFold drops a group
  // answer of the wrong length rather than the viewer.
  still_watching_early: z.array(z.number().min(0).max(100)).optional(), // at 1 s, at 2 s
  still_watching: z.array(z.number().min(0).max(100)).optional(),       // at the end of each segment
  per_100: Per100Schema.optional(),
});

// No count here (2026-12-06). This was `.length(10)` (D-01), and it threw a short answer away before
// runFold could look at it: 10 of the 11 video runs that saved no audience in the 60 days to
// 2026-12-06 failed it on both attempts ("Too small: expected array to have >=10 items"), most of them
// talking videos whose slot plan repeats an archetype. The ten-viewer contract is enforced in runFold,
// where it can be enforced per viewer: alignFoldToSlots keeps only the asked viewers and the salvage
// floor (MIN_VALID_PERSONAS) decides whether enough came back.
export const FoldResponseSchema = z.object({
  personas: z.array(FoldArchetypeSchema),
});

export type FoldResponse = z.infer<typeof FoldResponseSchema>;

// =====================================================
// Coercion layer — salvage small-model (omni-flash) TYPE sloppiness before Zod.
// Flash fails the fold not on the simulation TASK but on FORMAT: it emits a string/null
// where a number is required (scroll_past_second), or returns a bare top-level array
// instead of {personas:[...]}. `response_format: json_object` does NOT constrain types,
// and `json_schema` strict is NOT honored by DashScope on omni-flash (returns an array).
// This coerces types/shape WITHOUT fabricating signal: missing numbers default low,
// out-of-range values clamp, missing reactions → [] (drops that persona's diversity, never
// inflates it). runFold still enforces the viewer contract afterward (asked slots, floor of six).
// Verified: omni-flash + coercion held avgRange 0.48 @ 10s where raw flash hard-failed.
// (.planning/quick/20260614-engine-pipeline-audit/)
// =====================================================
function coerceNumber(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(/[^0-9.\-]/g, ""));
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}
const clampRange = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A number the model wrote, read like `coerceNumber`, or null when there is none to read. */
function readNumber(v: unknown): number | null {
  const n = coerceNumber(v, Number.NaN);
  return Number.isFinite(n) ? n : null;
}

/**
 * A list of head counts out of 100, or undefined when any entry is not a number. A missing count is
 * left out, never filled in: a made-up 0 or 100 would draw a line the model did not answer.
 */
function coerceCounts(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const counts = v.map(readNumber);
  return counts.every((n): n is number => n !== null) ? counts.map((n) => clampRange(n, 0, 100)) : undefined;
}

/** The five action counts, or undefined unless all five are numbers (same rule as `coerceCounts`). */
function coercePer100(v: unknown): Per100 | undefined {
  if (!v || typeof v !== "object") return undefined;
  const raw = v as Record<string, unknown>;
  const out = {} as Per100;
  for (const key of PER_100_KEYS) {
    const n = readNumber(raw[key]);
    if (n === null) return undefined;
    out[key] = clampRange(n, 0, 100);
  }
  return out;
}

/** Coerce a raw parsed fold response into FoldResponseSchema-compatible shape (types only). */
export function coerceFoldResponse(raw: unknown): unknown {
  // Flash sometimes returns a bare array of personas instead of {personas:[...]}.
  const obj = Array.isArray(raw) ? { personas: raw } : (raw as { personas?: unknown });
  const personas = Array.isArray(obj?.personas) ? obj.personas : [];
  return {
    personas: personas.map((p) => {
      const pp = (p ?? {}) as Record<string, unknown>;
      const reactions = Array.isArray(pp.segment_reactions) ? pp.segment_reactions : [];
      return {
        archetype: String(pp.archetype ?? ""),
        persona_id: String(pp.persona_id ?? ""),
        watch_through_pct: clampRange(coerceNumber(pp.watch_through_pct), 0, 100),
        share_intent: clampRange(coerceNumber(pp.share_intent), 0, 100),
        comment_intent: clampRange(coerceNumber(pp.comment_intent), 0, 100),
        save_intent: clampRange(coerceNumber(pp.save_intent), 0, 100),
        rewatch_intent: clampRange(coerceNumber(pp.rewatch_intent), 0, 100),
        scroll_past_second: Math.max(0, coerceNumber(pp.scroll_past_second)),
        segment_reactions: reactions.map((r) => {
          const rr = (r ?? {}) as Record<string, unknown>;
          return {
            attention: clampRange(coerceNumber(rr.attention), 0, 1),
            swipe_predicted: rr.swipe_predicted === true || rr.swipe_predicted === "true",
          };
        }),
        still_watching_early: coerceCounts(pp.still_watching_early),
        still_watching: coerceCounts(pp.still_watching),
        per_100: coercePer100(pp.per_100),
      };
    }),
  };
}
