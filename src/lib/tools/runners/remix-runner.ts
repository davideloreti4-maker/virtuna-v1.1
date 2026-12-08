/**
 * remix-runner.ts — Remix pipeline orchestrator (Plan 06-04, Task 1).
 *
 * Revives the live engine/remix decode+adapt chain (D-05/D-06, per 06-SCOUT.md).
 * Does NOT rebuild — imports the 5 confirmed-reusable functions as-is.
 *
 * Pipeline stages:
 *
 * 1. RESOLVE: resolveAndRehost(url, requestId) → {signedUrl, cleanup}
 *    cleanup() MUST be called in finally — unconditional (T-03-02 derive-and-drop).
 *
 * 2. PERCEIVE: analyzeVideoWithOmni(signedUrl, { platform: sourcePlatform }) — the source's own
 *    platform, TikTok or Instagram; perception only (NOT Max scoring — D-05a).
 *    Uses the Omni path, not the protected SIM-1 Max video-scoring path.
 *
 * 3. DECODE: omniOutputToStructuralInput(omni) → OmniStructuralInput|null;
 *    runDecode(structural) → DecodeResult|null.
 *    If null → return {blocks:[], error:"decode_failed"} (graceful — Pitfall 6).
 *
 * 4. ADAPT: decodeResultToAdaptInput(decode, niche) → AdaptInput (luck NEVER mapped — D-01);
 *    generateAdaptConcepts(adaptInput) → AdaptConcept[]|null.
 *    Pick ONE concept: concepts[0] (cardinality A3/scout — studio one-card aesthetic).
 *
 * 5. GATE (D-05 opener-scoped): runFlashTextMode(chosen.hook, "hook", panel)
 *    → aggregateFlash(personas) → {band, fraction} + lead scrollQuote.
 *    Gate is on the ADAPTED hook only — never the full decode (Pitfall 5 honesty spine).
 *
 * 6. BUILD: assemble remix-card block. sourceDecode carries REAL 4-beat decode anatomy
 *    (D-05 moat). Validate via RemixCardBlockSchema.safeParse (D-14). Return 0 or 1 block.
 *
 * D-05a ISOLATION — MUST NOT import:
 *   - runPredictionPipeline (protected SIM-1 Max video-scoring path)
 *   - aggregateScores (engine scoring aggregator)
 *   - usage_tracking (engine usage accounting)
 * Do NOT touch ENGINE_VERSION (no version bump from decode/adapt usage — 06-SCOUT.md D-05a GREEN).
 */

import { nanoid } from "nanoid";
import { resolveAndRehost, type ResolvedPost } from "@/lib/engine/remix/resolve-and-rehost";
import { buildVideoEvidence, evidenceMetric, type RunEvidence } from "@/lib/tools/evidence";
import { formatCount } from "@/lib/account-metrics/account-metrics";
import { analyzeVideoWithOmni } from "@/lib/engine/qwen/omni-analysis";
import { parseVideoLink, type VideoPlatform } from "@/lib/platform/video-link";
import { omniOutputToStructuralInput, runDecode } from "@/lib/engine/remix/decode";
import { decodeResultToAdaptInput } from "@/lib/engine/remix/decode-types";
import type { AdaptedBeat } from "@/lib/engine/remix/decode-types";
import { buildBlueprint } from "@/lib/engine/remix/blueprint";
import type { SourceBlueprint } from "@/lib/engine/remix/blueprint";
import { generateAdaptConcepts } from "@/lib/engine/remix/adapt";
import { extractBeatFrames } from "@/lib/remix/beat-frames";
import { startSourceFrames, type SourceFrames, type WaitFrames } from "@/lib/remix/source-frames";
import { cutBeatClips, uploadBeatClips } from "@/lib/remix/beat-clips";
import type { CutResult } from "@/lib/remix/beat-clips";
// New Qwen call system (2026-07-22): the persona SIM is GONE from the remix path (fan-out from
// hooks-runner). The ADAPT call is the generation call — it now self-estimates each adapted hook's
// /10 + stop-quote, and bandFromStops turns that into the projected band (SIM's 6/3 calibration
// SSOT). runFlashTextModeBatch / aggregateFlash / buildReactionPanel / buildFlashWeighting /
// characterizeContent / reactPopulation were the SIM-path machinery and are no longer imported — the
// per-persona reaction + population belong to the user-fired simulation now.
import { bandFromStops } from "@/lib/engine/flash/flash-aggregate";
import { buildAudienceGroundingLine } from "@/lib/audience/audience-grounding";
import type { Audience } from "@/lib/audience/audience-types";
import type { IntentLens } from "@/lib/audience/intent-lens";
import { RemixCardBlockSchema } from "@/lib/tools/blocks";
import type { RemixCardBlock, HookProof } from "@/lib/tools/blocks";
import { creatorNiche, type ProfileRow } from "@/lib/kc/profile-role-map";
// pinPredictedSignature (the FLYWHEEL pin) pinned the rank-1 adapted hook's SIM personas; with no SIM
// on this path it moves to the fired simulation. Only the RunnerPinContext type is still referenced
// (the accepted-but-unused `pin` input, kept so the route call site is unchanged).
import type { RunnerPinContext } from "./predicted-pin";
import { remixCreatorOf } from "./remix-creator";

// ─── Input / Output types ─────────────────────────────────────────────────────

export interface RemixPipelineInput {
  /** The source video's link, TikTok or Instagram, as the route checked it (`parseVideoLink`). */
  url: string;
  /** The run's TARGET platform (the creator's audience), never the source's. */
  platform: "tiktok" | "instagram" | "youtube";
  /** Creator profile — null = cold-start, niche defaults to "general". */
  profileRow: ProfileRow | null;
  /** Unique request ID for the temp rehost path (prevents concurrent collision). */
  requestId: string;
  /**
   * Active audience for this run (08-04 — steer closure + REMIX-01; mirrors 07-04 ideas-runner).
   * null or is_general → profile-based niche + DEFAULT weights (byte-identical no-op for General).
   * Calibrated audience → audience niche steers the adapt + Flash panel; repaint feeds Flash;
   * audienceName surfaces the as-your-{audience} steer tag on the card (D-03).
   */
  audience?: Audience | null;
  /**
   * Per-run reaction lens (GAP-C2 / §P.10). `sell` re-frames the adapted-hook-SIM verdict toward
   * purchase intent; `grow`/undefined → byte-identical no-op. Calibrated-audience only (gated below).
   */
  intent?: IntentLens;
  /**
   * The creator's brief (D3) — what THEY want out of this source. When present it becomes the
   * adapt call's `target` and the profile/audience niche is only the fallback, so a fitness
   * source can be remixed into SaaS onboarding. Absent/null → niche, exactly as before.
   */
  brief?: string | null;
  /**
   * FLYWHEEL-02: when present, pin the run's predicted disposition vector (the
   * adapted hook's personas) + audience_id post-SIM. Non-fatal — never blocks the card.
   */
  pin?: RunnerPinContext;
  /**
   * Progress callback fired at the REAL pipeline phase boundaries (Resolving → Decoding →
   * Adapting → Simulating your audience). Wired to the route's SSE `send("stage", …)` so the
   * spine reflects genuine phase timing. Optional/no-op — absent = unchanged. Honesty spine:
   * true boundaries, never a fake timer.
   */
  onStage?: (name: string, status: "active" | "done") => void;
  /**
   * EVIDENCE callback — fired once, the moment the actor hands back the post (inside Resolving,
   * before the mp4 is downloaded and re-hosted).
   *
   * Remix is the run with the longest evidence-rich head start in the product: the source's cover,
   * @handle and view count are in hand within seconds, and the two model calls that follow
   * (Decoding, Adapting) take the next ~50s. That whole stretch used to render a spine of words
   * about a video the creator could not see. Never fires when the resolve returned neither a
   * handle nor a cover — there is nothing honest to show.
   */
  onEvidence?: (evidence: RunEvidence) => void;
  /**
   * The source's own frames for a step, as they are stored (source-frames.ts, owner 2026-12-08): the
   * decode step's empty slots the moment it starts, then each frame as it lands. Wired to the recorder's
   * `frames` — the new look's steps only, never an `evidence` frame. Fires only when the scrape gave the
   * video's length (the pass needs it before the decode has measured it).
   */
  onFrames?: (stage: string, frames: WaitFrames) => void;
}

export interface RemixPipelineResult {
  /** 0 or 1 validated remix-card block (cardinality A3 — one-card). */
  blocks: RemixCardBlock[];
  /** Warnings from any stage. */
  warnings: string[];
  /**
   * The shoot sheet this run assembled, for the ROUTE to write (phase 1, 2026-08-10).
   *
   * The runner mints the id and stamps it on the cards, but does not persist: every DB write on
   * this path stays in the route, where the authenticated client already lives, and the runner
   * stays pure enough to test without a database.
   *
   * REQUIRED, not optional, and for the same reason `AdaptInput.blueprint` is: an optional field
   * lets a new early-return forget it and ship a card pointing at nothing, with tsc silent. null
   * is the honest "this source had no timed segments" — a real statement, not an omission.
   */
  blueprint: {
    /** nanoid(12) — the id already stamped on every block's `props.blueprintId`. */
    id: string;
    payload: SourceBlueprint;
    /** One entry per emitted card, in the SAME (ranked) order as `blocks`. */
    script: AdaptedBeat[][];
    /** The resolved source post URL — a URL, not a canonical platform video id. */
    sourceVideoId: string;
    /**
     * PHASE 4 — storage paths of the clips that LANDED in the `clips` bucket (uploaded only when
     * this blueprint object exists — cut and upload are split exactly so a failed run cannot
     * orphan objects the reaper's clip_uris worklist would never see). [] when cutting failed or
     * was skipped; the route writes this to `remix_blueprints.clip_uris`.
     */
    clipPaths: string[];
  } | null;
  /**
   * Error discriminant:
   *   "resolve_failed"  — URL could not be resolved / re-hosted (Apify failure)
   *   "decode_failed"   — omniOutputToStructuralInput or runDecode returned null (Pitfall 6)
   *   "adapt_failed"    — generateAdaptConcepts returned null or empty (graceful failure)
   */
  error?: "resolve_failed" | "decode_failed" | "adapt_failed";
}

// selectLeadScrollQuote was removed with the persona SIM (new Qwen call system): the lead quote is
// now the adapt call's self-emitted `stopQuote`, not a pick from a reacted panel.

/**
 * Coerce the adapt call's self-estimated stop-count into a clean integer 0–10. Accepts a number or a
 * numeric string ("8", "8/10" → 8). Anything missing/malformed → 0, which bands as Weak and ranks
 * the concept LAST — the honest degrade, never a fabricated high. Mirrors hooks-runner.
 */
function coercePersonaStops(raw: unknown): number {
  const n =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? parseInt(raw, 10)
        : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(10, Math.round(n)));
}

// ─── runRemixPipeline ─────────────────────────────────────────────────────────

/**
 * Full Remix pipeline: resolve URL → real structural decode → niche adapt
 * → opener Flash gate → ONE remix-card block.
 *
 * Returns 0 or 1 validated remix-card block.
 * Returns 0 blocks on resolve, decode, or adapt failure — never throws.
 *
 * cleanup() is called unconditionally in a finally block (T-03-02 derive-and-drop).
 *
 * @param input.url  The source video's link (TikTok or Instagram)
 * @param input.platform    Target platform
 * @param input.profileRow  Creator profile (null = cold-start)
 * @param input.requestId   Unique ID for the temp rehost path
 */
export async function runRemixPipeline(input: RemixPipelineInput): Promise<RemixPipelineResult> {
  const { url, platform, profileRow, requestId, audience = null } = input;
  const allWarnings: string[] = [];
  // NOTE: `input.intent` (the sell/grow reaction lens) only ever reframed the persona-SIM verdict.
  // With the SIM removed from generation it is unused on this path for now; it re-attaches to the
  // user-fired simulation when that wiring lands. Kept on the interface so the route call site is
  // unchanged. Same for `input.pin` (the FLYWHEEL pin — see below).

  // ── STEER (08-04 / AUD-STEER + REMIX-01): audience-grounding + niche ──
  // buildAudienceGroundingLine delegates to buildGroundingLine for General/null (no-op).
  const isCalibrated = Boolean(audience && !audience.is_general);
  const { line: groundingLine } = buildAudienceGroundingLine(audience, platform, profileRow);
  void groundingLine; // grounding folds into the adapt niche + card steer tag below

  // The SOURCE's platform, read from its link (the route refused anything else): an Instagram reel is
  // perceived as one — omni's prompt names "Instagram Reels", as a Test of the same reel does (spec
  // 2026-12-07 §2-D, §3 PR2). Not `platform`: that is the run's TARGET, the creator's audience. A TikTok
  // source sends omni exactly the prompt it always did (platform-prompts.test.ts).
  const sourcePlatform: VideoPlatform = parseVideoLink(url)?.platform ?? "tiktok";

  // The persona SIM is GONE from this path (new Qwen call system): no flashWeighting, no
  // buildReactionPanel, no population characterization. The ADAPT call self-estimates each adapted
  // hook's /10 (RATE step below), and the per-persona reaction + population belong to the user-fired
  // simulation now.

  // ── STEP 1: RESOLVE — resolveAndRehost wraps temp mp4 rehost ──────────────────
  // cleanup MUST run in finally (T-03-02 — derive-and-drop invariant).
  // resolve_failed is caught outside the try/finally so cleanup is still attempted below
  // if possible. But since resolveAndRehost itself fails before returning cleanup,
  // we catch resolve errors separately and return early.

  let signedUrl: string;
  let cleanup: () => Promise<void>;
  // Source video cover (display-only thumbnail for the card) — captured from the resolve
  // step, NOT a media reference. Undefined when the rehost item carried no cover.
  let sourceCoverUrl: string | undefined;
  // Who made the post we are remixing, and how it did (resolve step). The card's receipt.
  let sourceHandle: string | undefined;
  let sourceViews: number | undefined;
  let sourcePostUrl: string | undefined;
  // The video's length as the scrape measured it: what lets the frame pass start with the decode.
  let sourceDurationS = 0;

  // The post the actor returned, handed to the loading spine the moment it is in hand: BEFORE our own
  // download and re-host of the mp4, which can take as long as the scrape (live run 2026-12-08: actor
  // done at +42 s, the chip at ~+80 s when it waited for the re-host). A remix run then holds this
  // evidence for the rest of its wait; showing it is what turns "Getting the video" and "Decoding"
  // from words into a visible fact. A post whose file then fails to download was still found.
  // Wrapped: an evidence emit that throws must not lose a resolve we are paying for.
  const showPost = (post: ResolvedPost) => {
    if (!input.onEvidence) return;
    try {
      const evidence = buildVideoEvidence(
        () => "Reworking this video",
        [
          {
            handle: post.handle ?? null,
            image: post.coverUrl ?? null,
            href: post.sourceUrl ?? null,
            // No multiplier exists here and none is invented: the creator pasted this link, so
            // nothing measured it against a baseline (the same reason the remix card's receipt
            // passes fitLabel: null). Views are what the scrape actually returned.
            metric: evidenceMetric({ views: post.views ?? null, formatCount }),
          },
        ],
      );
      if (evidence) input.onEvidence(evidence);
    } catch {
      /* evidence is an enhancement — never fail the run for it */
    }
  };

  // ── STAGE: Resolving (real boundary — pull + rehost the source video) ──
  input.onStage?.("Resolving", "active");
  try {
    const resolved = await resolveAndRehost(url, requestId, { onPost: showPost });
    signedUrl = resolved.signedUrl;
    cleanup = resolved.cleanup;
    sourceCoverUrl = resolved.coverUrl;
    sourceHandle = resolved.handle;
    sourceViews = resolved.views;
    sourcePostUrl = resolved.sourceUrl;
    sourceDurationS = resolved.durationSeconds ?? 0;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    allWarnings.push(`Resolve failed: ${msg}`);
    return { blocks: [], warnings: allWarnings, blueprint: null, error: "resolve_failed" };
  }
  input.onStage?.("Resolving", "done");

  // Declared out here because the `finally` awaits it: the beat-frame job reads `signedUrl`, so
  // it has to be joined before `cleanup()` drops the object it reads.
  let framesPromise: Promise<{ beatFrames: number; scrubFrames: number }> | null = null;
  // Phase 4: the clip cut reads `signedUrl` too, so it is joined in the same finally. Its
  // UPLOAD, though, happens on the success path only — see (d) below and beat-clips.ts.
  let cutPromise: Promise<CutResult> | null = null;
  // The frame pass started with the decode (source-frames.ts); null when the scrape gave no length, and
  // the frames then come after the decode as before (`extractBeatFrames`).
  let sourceFrames: SourceFrames | null = null;
  // The run handed back cards: the frames stay (the sheet and the stored wait show them). Otherwise the
  // early frames are removed in the finally — the `filmstrips` bucket is never reaped.
  let delivered = false;

  // cleanup is now available — wrap all subsequent work in try/finally
  try {
    // ── STEP 2: PERCEIVE — analyzeVideoWithOmni (perception only, NOT Max scoring — D-05a) ──
    // ── STAGE: Decoding (real boundary — perceive + decode what made it work) ──
    input.onStage?.("Decoding", "active");
    // Minted HERE, before the decode, rather than at block-assembly time (where it used to live): the
    // frames are stored under this id as their prefix, and their pass now starts with the decode. The
    // ROUTE still owns the row write — this only needs the id to exist early.
    const blueprintId = nanoid(12);
    // ── THE DECODE STEP'S FRAMES — the sheet's frame pass, started with the decode (owner 2026-12-08) ──
    // The scrub frames need only the video's length, which the scrape gave: the step draws its slots at
    // once and fills while omni reads (~90 s live), instead of showing nothing until the decode is done.
    // Not awaited here; joined in the `finally` before `cleanup()` (the pass reads `signedUrl`).
    if (sourceDurationS > 0) {
      sourceFrames = startSourceFrames(signedUrl, blueprintId, sourceDurationS, (frames) => {
        input.onFrames?.("Decoding", frames);
      });
    }
    const omni = await analyzeVideoWithOmni(signedUrl, { platform: sourcePlatform });

    // ── STEP 3: DECODE ───────────────────────────────────────────────────────────
    // omniOutputToStructuralInput: maps Omni output → flat OmniStructuralInput | null
    // runDecode: decodes structural input → DecodeResult | null (Pitfall 6 graceful)
    // The two null branches are SPLIT rather than folded into one ternary. Folded, `structural`
    // stays `T | null` past the guard for TypeScript (it cannot narrow one variable from another
    // being non-null), which forces a second, unreachable `emptyBlueprint()` branch below purely
    // to satisfy the compiler. Split, `structural` is narrowed and the blueprint has exactly one
    // source. Same two error discriminants, same graceful degrade (Pitfall 6).
    const structural = omniOutputToStructuralInput(omni);
    if (!structural) {
      allWarnings.push("omniOutputToStructuralInput returned null — decode_failed graceful (Pitfall 6).");
      return { blocks: [], warnings: allWarnings, blueprint: null, error: "decode_failed" };
    }

    const decode = await runDecode(structural);
    if (!decode) {
      allWarnings.push("Decode returned null — decode_failed graceful (Pitfall 6).");
      return { blocks: [], warnings: allWarnings, blueprint: null, error: "decode_failed" };
    }
    input.onStage?.("Decoding", "done");

    // The timed skeleton — assembled from the SAME omni response runDecode just collapsed into
    // four prose sentences. Deterministic, no model call, no extra spend. `buildBlueprint`
    // returns `emptyBlueprint()` itself on a segment-less source, so the no-video shape is
    // already covered here and nothing needs to construct one.
    const blueprint = buildBlueprint(structural);
    const hasBeats = blueprint.beats.length > 0;

    // ── PHASE 3: BEAT FRAMES — start now, await before cleanup ────────────────────
    // Deliberately NOT awaited here. `signedUrl` stays alive until this function's `finally`, and
    // the adapt call below takes ~50s — so extraction runs inside a window the creator is already
    // waiting through, instead of adding its own. The `finally` awaits it before `cleanup()`, so
    // the temp mp4 still cannot outlive the run (T-03-02 unchanged).
    //
    // `from_fixed_buckets` beats are SKIPPED: that grid describes no video at all (evenly spaced
    // cells over a very likely invented duration), so its timestamps point at nothing. Frames cut
    // from them would be real pixels under fabricated times — the one thing worse than no frames,
    // and the exact reason RemixBeats refuses to print that sheet.
    // With the pass already run (`sourceFrames`), the beat frames are picked from it: no second read.
    const realBeats = hasBeats && blueprint.from_fixed_buckets !== true;
    framesPromise = sourceFrames
      ? sourceFrames.finish(realBeats ? blueprint.beats : null)
      : realBeats
        ? extractBeatFrames(signedUrl, blueprintId, blueprint.beats, blueprint.duration_s)
        : null;

    // ── PHASE 4: BEAT CLIPS — cut now (overlaps adapt), upload only on success ────────────
    // Same fixed-buckets gate as frames: clips cut against fabricated timestamps are real
    // pixels under invented times.
    cutPromise =
      hasBeats && blueprint.from_fixed_buckets !== true
        ? cutBeatClips(signedUrl, blueprint.beats, blueprint.duration_s)
        : null;

    // ── STEP 4: ADAPT ────────────────────────────────────────────────────────────
    // decodeResultToAdaptInput: bridges DecodeResult → AdaptInput (luck NEVER mapped — D-01)
    // generateAdaptConcepts: 3 niche-adapted concepts or null on graceful failure
    // REMIX-01 steer: when a calibrated audience is active, the adapt niche targets that
    // audience (name + goal) instead of the generic profile niche alone. General → profile niche.
    // `creatorNiche`: niche_primary, else the niche the creator typed at /start.
    const profileNiche = creatorNiche(profileRow) ?? "general";
    const audienceNiche =
      isCalibrated && audience
        ? `${profileNiche} · ${audience.name}${audience.goal_label ? ` (${audience.goal_label})` : ""}`
        : profileNiche;
    // D2/D3: the decoded anatomy PLUS the timed skeleton to write against, PLUS the creator's
    // own brief when they gave one. `decodeResultToAdaptInput` fills `blueprint` with
    // `emptyBlueprint()` and `target` with null — it starts from a STORED DecodeResult and has
    // no video in reach — so both are overridden here, where the video actually is.
    const adaptInput = {
      ...decodeResultToAdaptInput(decode, audienceNiche),
      blueprint,
      target: input.brief ?? null,
      // The creator's own words from You (plan 2026-11-24-you): never, about them, how they sound,
      // and what they sell when the brief asks to sell. Null with none to print or the new look off,
      // and the prompt is as before.
      creator: remixCreatorOf(profileRow, input.brief),
    };

    // ── STAGE: Adapting (real boundary — rewrite the concepts for your audience) ──
    input.onStage?.("Adapting", "active");
    let concepts: Awaited<ReturnType<typeof generateAdaptConcepts>>;
    try {
      concepts = await generateAdaptConcepts(adaptInput);
    } catch (adaptErr) {
      const msg = adaptErr instanceof Error ? adaptErr.message : String(adaptErr);
      allWarnings.push(`Adapt generation threw: ${msg}`);
      return { blocks: [], warnings: allWarnings, blueprint: null, error: "adapt_failed" };
    }

    if (!concepts || concepts.length === 0) {
      allWarnings.push("generateAdaptConcepts returned null/empty — adapt_failed graceful.");
      return { blocks: [], warnings: allWarnings, blueprint: null, error: "adapt_failed" };
    }
    input.onStage?.("Adapting", "done");

    // ── STEP 5: RATE (projection — NO SIM) — the adapted hook's /10 rode the ADAPT call ──
    // New Qwen call system: the ADAPT call (generateAdaptConcepts) is the generation call, and it
    // now self-estimated each concept's stop-count (personaStops /10) + a stop-quote. There is NO
    // batched Flash SIM, NO population characterization on this path any more — the per-persona cast
    // + the N-individual projection are MEASURED artefacts that belong to the user-fired simulation
    // ("See the room →"). band via bandFromStops (shares the SIM's 6/3 calibration SSOT), fraction as
    // the honest "N/10 stop", quote = the stopQuote. This rates the ADAPTED hook only (Pitfall 5).
    interface RatedConcept {
      concept: (typeof concepts)[number];
      band: "Strong" | "Mixed" | "Weak";
      fraction: string;
      scrollQuote: string;
      stops: number; // the projected /10 — the rank key
      generationIndex: number;
    }

    const rated: RatedConcept[] = concepts.map((concept, i) => {
      const stops = coercePersonaStops(concept.personaStops);
      return {
        concept,
        band: bandFromStops(stops),
        fraction: `${stops}/10 stop`,
        scrollQuote: typeof concept.stopQuote === "string" ? concept.stopQuote.trim() : "",
        stops,
        generationIndex: i,
      };
    });

    // RANK (keep-all): best → worst by the projected /10 stop-count. Tie-break preserves generation
    // order. Bands derive monotonically from `stops`, so this single sort is already band-consistent
    // (Strong before Mixed before Weak) — no separate tier ordinal needed. (Same keep-all + rank
    // selection behaviour as before — only the ranking SIGNAL moved from the SIM to the /10.)
    rated.sort((a, b) => {
      const stopDiff = b.stops - a.stops; // descending
      if (stopDiff !== 0) return stopDiff;
      return a.generationIndex - b.generationIndex;
    });

    // FLYWHEEL-02 pin REMOVED from the generation path: it pinned the rank-1 adapted hook's SIM
    // personas, and no SIM runs here now. The predicted-vector pin moves to the user-fired
    // simulation. `input.pin` is accepted but unused on this path (route call site unchanged).

    // ── STEP 6: BUILD — one remix-card per ranked concept (D-05 moat: real 4-beat decode) ──
    // sourceDecode is the SAME real structural decode for every card (shared source video).
    // Beat order: hook_pattern → structure_pacing → the_turn → emotional_beat (D-06)
    const beatBody = (id: string) => decode.beats.find((b) => b.id === id)?.body ?? "";
    const sourceDecode = {
      hookPattern: beatBody("hook_pattern"),
      structure: beatBody("structure_pacing"),
      theTurn: beatBody("the_turn"),
      emotionalBeat: beatBody("emotional_beat"),
      ...(decode.whyPlain ? { whyPlain: decode.whyPlain } : {}),
    };

    // The source receipt (§11f) — the SAME anatomy the grounded cards carry, so a remix names
    // the video it adapted instead of showing an anonymous thumbnail. Requires a handle: an
    // unnamed source is not attributable, and a receipt that cannot say WHOSE video it was is
    // not a receipt (mirrors buildProofFromSource's honesty gate).
    //
    // Everything we cannot honestly know about a pasted video stays null — there is no
    // follower baseline here, hence no multiplier and no basis label; nothing scored this
    // video against the audience, hence no fit. The receipt shows the creator, the reach, and
    // a link back. Nothing else.
    const sourceProof: HookProof | null = sourceHandle
      ? {
          handle: sourceHandle,
          videoUrl: sourcePostUrl ?? url,
          coverUrl: sourceCoverUrl ?? null,
          views: sourceViews ?? null,
          hookTemplate: null,
          archetype: null,
          multiplier: null,
          baselineLabel: null,
          fitLabel: null,
        }
      : null;

    const blocks: RemixCardBlock[] = [];
    // Each surviving card's own beat script, pushed IN LOCKSTEP with `blocks` — never mapped
    // from `rated` afterwards. A card dropped by the D-14 gate below would shift every later
    // index by one, and a card silently rendering its neighbour's shoot sheet is not a visible
    // failure: it looks like a sheet.
    const scripts: AdaptedBeat[][] = [];
    for (const r of rated) {
      const blockData = {
        type: "remix-card" as const,
        props: {
          // Adapt output — the niche-adapted concept anatomy (AdaptConcept UI mapping D-09)
          adaptedHook: r.concept.hook,
          angle: r.concept.angle,
          whoItsFor: r.concept.who_its_for,
          formatBorrowed: r.concept.format_borrowed,

          // The shoot sheet's address: which row, and which script inside it. Stamped only when
          // the source actually yielded beats — a card pointing at a beat-less row is a sheet
          // that can never render, and Task 4's table stores `emptyBlueprint()` happily.
          ...(hasBeats ? { blueprintId, blueprintVariant: blocks.length } : {}),

          // READY TO FILM (owner 2026-07-22) — the shoot plan for YOUR adapted version. Omitted
          // when the adapt model returned none, so a pre-wiring remix card stays byte-identical.
          ...(r.concept.production ? { production: r.concept.production } : {}),

          // Source decode anatomy — REAL 4-beat structural decode (D-05 moat)
          sourceDecode,

          // Source video cover thumbnail (display-only) — omitted when the resolve step
          // surfaced none (additive / back-compat). Still emitted for blocks stored before
          // `proof` existed; the renderer now prefers the receipt when present.
          ...(sourceCoverUrl ? { coverUrl: sourceCoverUrl } : {}),

          // The attributed source post — null when the actor named no author.
          ...(sourceProof ? { proof: sourceProof } : {}),

          // Opener-scoped band signal (Pitfall 5 — adapted hook scroll-stop ONLY)
          band: r.band,
          fraction: r.fraction,
          scrollQuote: r.scrollQuote,
          model: "sim1-flash" as const,
          // PROJECTION (new call system): the adapted-hook band/fraction/quote are the adapt call's
          // self-estimate, not a measured reaction. The renderer gates ALL measurement language on
          // this; the measured verdict replaces the projection when the creator fires "See the room →".
          provenance: "projected" as const,

          // 08-04 / D-03 STEER tag — populated only for a calibrated audience (General → omitted).
          ...(isCalibrated && audience ? { audienceName: audience.name } : {}),

          // personas + population INTENTIONALLY OMITTED — the per-card cast and the N-individual
          // projection are MEASURED artefacts of the fired simulation, not the generation-time card.
        },
      };

      // D-14 belt-and-suspenders validation at the runner boundary
      const validated = RemixCardBlockSchema.safeParse(blockData);
      if (!validated.success) {
        allWarnings.push(
          `remix-card block validation failed — dropped: ${validated.error.message}`,
        );
        continue;
      }
      blocks.push(validated.data as RemixCardBlock);
      scripts.push(r.concept.script ?? []);
    }

    // Phase 4: collect the cut (the adapt call has already paid its wall-clock — this await is
    // ~0ms) and upload ONLY when a blueprint is about to exist. The paths must be in hand HERE:
    // the finally runs after this object literal is assembled, so an await placed there could
    // never put paths on the return value.
    const cut = cutPromise ? await cutPromise.catch(() => null) : null;
    const clipPaths =
      cut && cut.files.length > 0 && hasBeats && blocks.length > 0
        ? await uploadBeatClips(blueprintId, cut.files)
        : [];

    delivered = blocks.length > 0;
    return {
      blocks,
      warnings: allWarnings,
      // Null on a segment-less source (nothing to write a sheet against) and on a run whose
      // every card failed validation (a row no card points at is landfill).
      blueprint:
        hasBeats && blocks.length > 0
          ? {
              id: blueprintId,
              payload: blueprint,
              script: scripts,
              // The URL the resolve step returned, falling back to the one the creator pasted.
              sourceVideoId: sourcePostUrl ?? url,
              clipPaths,
            }
          : null,
    };

  } finally {
    // Phase 3: the frame job reads `signedUrl`, so it MUST finish before the object is dropped.
    // Awaited here rather than at its call site so it overlaps the adapt call, and `.catch` so a
    // frame failure can never stop `cleanup()` — the derive-and-drop invariant outranks it.
    // `extractBeatFrames` carries its own budget, so this cannot wait indefinitely.
    // The early pass (`sourceFrames`): a run with no cards removes what it stored (`discard` joins the
    // pass and any beat uploads first); a delivered run keeps them, joined through `framesPromise`.
    if (sourceFrames && !delivered) await sourceFrames.discard().catch(() => {});
    else if (framesPromise) await framesPromise.catch(() => {});

    // Phase 4: join the cut (it reads `signedUrl` — budget-capped, so this cannot wait
    // indefinitely) and drop its temp dir. Runs on EVERY path; dispose is idempotent, so the
    // success path having already consumed the files is fine.
    if (cutPromise) {
      const cut = await cutPromise.catch(() => null);
      await cut?.dispose();
    }

    // T-03-02: cleanup() MUST run unconditionally — temp mp4 removed regardless of outcome
    await cleanup();
  }
}
