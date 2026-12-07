import OpenAI from "openai";

const DASHSCOPE_ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";

let client: OpenAI | null = null;

export function getQwenClient(): OpenAI {
  if (!client) {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) throw new Error("Missing DASHSCOPE_API_KEY environment variable");
    // maxRetries:0 — every engine stage owns its own retry loop (+ circuit breaker on
    // deepseek). The SDK default (2) stacks on top of those manual loops → up to 6 HTTP
    // attempts on a single Omni call. Make the app the sole retry authority: predictable
    // latency tail + cost. (Audit A2.)
    client = new OpenAI({ apiKey, baseURL: DASHSCOPE_ENDPOINT, maxRetries: 0 });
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
 * quantized to fixed band anchors (strong→85 / mid→50 / weak→20, deepseek.ts:458) and the
 * composite is a post-parse rubric-sum rather than a model-emitted number (F26, deepseek.ts:229).
 * A quantized score must flip a whole band to move; a free-form 0-10 factor only has to waver.
 * When a number here needs to be stable, quantize it — do not ask the model more firmly.
 *
 * NOT measured: the video path (`0.5·apollo + 0.5·fold_audience`, aggregator.ts:926). Eval is
 * text-mode only (eval-runner.ts:116-123), so this does not affect eval numbers — but it is what
 * production scores on.
 */
export const QWEN_SEED = 7;

// Model ID constants — env-overridable, defaults to the agreed stack.
// Default flipped plus→flash 2026-06-06 (quick/20260605-engine-latency-quality-spine-ab):
// A/B-validated on 2 videos (easy + hard) — omni-flash HALVED the read (36→17s), held/
// improved the text substrate (richer verbatim, emotion_arc intact, correct flop detection
// on the weak-hook case) at ~5× lower GA cost. omni is the foundation the fold + Apollo
// both reason over → highest-leverage latency lever. Rollback: QWEN_OMNI_MODEL=qwen3.5-omni-plus.
export const QWEN_OMNI_MODEL      = process.env.QWEN_OMNI_MODEL      ?? "qwen3.5-omni-flash";
// Shared reasoning model (chat / decode / adapt / text-mode / fold / vision).
// Default 3.7-plus -> 3.7-FLASH 2026-08-04 (owner call): 3.7-flash is the same generation,
// accepts text + image + VIDEO (so every sighted call site keeps its capability), carries 1M
// context, and costs $0.03/$0.13 per M at ≤32K input against plus's $0.40/$1.60 — an order of
// magnitude. The audio boundary is unchanged and is the whole reason omni stays: 3.7-flash is
// DEAF, exactly like 3.7-plus was, so audio still enters only through QWEN_OMNI_MODEL above.
// ⚠️ The retired-flash note that used to sit here was about qwen3.6-FLASH, a previous
// generation: it was dropped in 2026-06-25 because plus held multi-output reactions (SIM
// candidates, fold personas) far more distinct. That risk does not transfer automatically to a
// newer model, but it is the thing to watch — the fold's diversity-collapse retry
// (FOLD_DIVERSITY_RETRY_TEMP) is the tripwire. Rollback: QWEN_REASONING_MODEL=qwen3.7-plus.
export const QWEN_REASONING_MODEL = process.env.QWEN_REASONING_MODEL ?? "qwen3.7-flash";
// Owner ruling 2026-12-06: the engine moves, call by call, onto three models — qwen4-max
// (QWEN_CREATIVE_MODEL, creative.ts), qwen3.8-flash (QWEN_UTILITY_MODEL, models.ts) and
// qwen3.8-omni-flash. A call that has not moved runs where the 2026-08-05 split put it:
// QWEN_OMNI_MODEL (the Wave 0 / audience-bake AUDIO sensor — a different family because 3.7 is
// deaf) or QWEN_REASONING_MODEL (text and video). See docs/MODEL-POLICY.md.
// The scoped constants below (APOLLO, CALIBRATE, WATCH, UNBOUND_CHAT) each name their model on
// their own line. They are KEPT as separate constants, not collapsed: each one is the seam that
// lets its path be held back and released independently. APOLLO, CALIBRATE and UNBOUND_CHAT were
// holdouts, each retired by fixing OUR layer — Apollo's cite contract and CALIBRATE's transport in
// #431, the artefact guard's structure blindness in #438's follow-up. Keeping the seam costs
// nothing and is what makes the next holdout cheap.
// Apollo reasoner model (the score-mode judge in deepseek.ts) — SCOPED separately from
// QWEN_REASONING_MODEL so Apollo can move independently of chat/decode/adapt/text-mode.
// ✅ Apollo IS ON 3.7-FLASH as of 2026-08-04 (#431) — the holdout was RETIRED by fixing our own
// prompt, not by giving up on the model. Read the history below before touching this line; the
// comment here said "STAYS ON 3.7-PLUS" for a while after the value had already flipped, which is
// exactly the kind of drift that makes someone rule the model out as a variable.
//
// The holdout, and why it ended:
//   Flash first measured at composite 53 with cites NONE, against plus at 81 with
//   [§2.1 §2.2 §2.3 §2.5] (`scripts/apollo-cite-harness.ts`, same video, same prompt). The cause
//   was OUR contract, not the model: it said to cite "ONLY inside the auditable fields" — a rule
//   about WHERE cites may go, which plus read as an instruction to cite and flash read as
//   permission not to. The § token is now required explicitly and ENFORCED (fewer than 4 of 6
//   cited `lever`s triggers a cite-specific retry; exhausting it logs an error + Sentry rather
//   than shipping an uncited read as the framework-grounded product). Re-measured on flash:
//   cites [§2.1 §2.2 §2.3 §2.5], 6/6 dimensions, identical to plus — and flash is the
//   DETERMINISTIC one (49/49 across runs where plus swings 52→80 on its own seed).
//
// ⚠️ ACCEPTED BEHAVIOUR CHANGE, not a silent one: flash grades ~30 composite points HARSHER,
// landing the hook band one step below plus where hook is ~80% of the composite (§2.0a),
// reproduced on a second clip (82 vs 53). Stricter rather than wrong — but it moves a number
// users see, and the owner took that call explicitly. Rollback: QWEN_APOLLO_MODEL=qwen3.7-plus.
// Deaf on both, so none of this is about capability.
export const QWEN_APOLLO_MODEL    = process.env.QWEN_APOLLO_MODEL    ?? "qwen3.7-flash";
// CALIBRATE synth model (audience/enrich-signature) — SCOPED separately for the same reason
// Apollo is: it can be held back without pinning the rest of the platform.
// ✅ CALIBRATE IS ON 3.7-FLASH as of 2026-08-04 (#431) — holdout retired by repairing transport,
// same as Apollo. (This comment also read "STAYS ON 3.7-PLUS" after the value flipped.)
//
// The holdout, and why it ended. Flash first scored 0/7 against plus's 3/3
// (`scripts/calibrate-synth-harness.ts`, real 32-post @zachking payload, byte-identical input),
// breaking the two HARD invariants in SynthSchema:
//   1. persona shares must sum to 1.0 (±0.02) — flash emitted 0.75-0.85 in all 7 runs. Repaired
//      by `normalize-shares.ts` inside SynthSchema (a 0.5–1.5 guard band).
//   2. in 2 of 7 runs it FLATTENED the shape, putting `personas`/`persona_weights` at the top
//      level instead of under `audience` — complete and correct, just unnested, which Zod saw as
//      undefined. Repaired by `liftFlattenedAudience()`: pure transport, a no-op on a correct
//      response.
// Both calls also gained a RETRY they never had. `defaultSynthesize` was single-shot, so any
// malformed response threw to calibration.ts and became `{ error: "scrape_failed" }` AFTER the
// Apify scrape was already paid for — blaming the scrape for a synthesis failure. That was real
// fragility on plus too; it just bit far more often on flash.
// Re-measured on flash: 3/3, ~12× cheaper, ~2× faster, persona quality unchanged (10/10 distinct
// creator-specific names, 0 archetype echoes, 0/8 flat axes).
// Note this was never the Apollo failure mode: CALIBRATE runs thinking OFF
// (enrich-signature.ts:391, D-01). Rollback: QWEN_CALIBRATE_MODEL=qwen3.7-plus.
//
// ✅ MOVED TO qwen4-max 2026-12-07 (owner ruling: three models only). Measured 2026-12-06 on the
// stored 32-post payload, thinking off: qwen4-max and 3.8-flash both pass the schema in 42 s / 43 s,
// but qwen4-max's personas are creator-specific ("Frame-stepping VFX detectives") where 3.8-flash's
// are generic ("Passive Watchers") and echo the prompt's example sentence.
// Rollback: QWEN_CALIBRATE_MODEL=qwen3.7-flash.
export const QWEN_CALIBRATE_MODEL = process.env.QWEN_CALIBRATE_MODEL ?? "qwen4-max";
// BAKE-WATCH model — the per-video call in the audience bake (enrich-signature's Call A).
//
// This was the LAST call in the platform still routing video to omni, and it was an exception to
// the policy three lines above rather than an instance of it: omni exists because 3.7 is DEAF, so
// its scope is audio. A sighted-but-deaf call belongs on the reasoning family.
//
// It stayed on omni because the bake watch used to be the only place we had audio at all — the
// system prompt said "WATCH the visuals AND LISTEN to the audio". But the same Apify bundle scrape
// that returns the mp4 ALSO returns TikTok's native subtitles, free, and this function was already
// fetching them — just afterwards, for the synthesis payload. Moving that fetch ahead of the watch
// hands the speech to a deaf model as TEXT, which is exactly the arrangement the fold already runs
// (`wave3/fold-prompts.ts`: "qwen3.7-flash ... WATCHES the video (sighted; deaf — audio is in the
// text block)") and the arrangement the Wave 0 split shipped in #433.
//
// What is genuinely lost is non-speech audio character — music, sfx, delivery tone — which a
// transcript cannot carry. The watch schema's `audio` field is now scoped to what the transcript
// supports and must never invent the rest; "no speech" was already a legal value.
//
// SCOPED rather than folded into QWEN_REASONING_MODEL for the reason every constant here is
// scoped: the bake is a one-time, per-audience, user-visible-quality path, so it should be
// rollable without moving chat/decode/adapt/fold with it.
//
// ✅ MOVED TO qwen3.8-omni-flash 2026-12-07 (owner ruling: three models only, omni for anything that
// should hear). It hears the video's own track again, so the watch prompt asks it to LISTEN; the
// subtitles still arrive as text for the exact words. The prompt follows this constant
// (`watchPrompt`, enrich-signature.ts): an omni model gets the listening prompt, any other the deaf
// one, byte for byte as 2026-08-05 shipped it.
// Rollback: QWEN_WATCH_MODEL=qwen3.7-flash (the deaf watch, prompt included; thinking stays sent off).
export const QWEN_WATCH_MODEL     = process.env.QWEN_WATCH_MODEL     ?? "qwen3.8-omni-flash";
// UNBOUND-CHAT model (an anonymous /go visitor's chat turn) — the THIRD holdout, and the third
// time the same lesson has been paid for: a cheaper model can pass every harness the swap thought
// to run and fail the one it did not.
//
// ✅ THE HOLDOUT IS RETIRED (2026-08-05). This path is on flash, and the property it was protecting
// is now owned by `createArtefactGuard` in chat-agent-loop.ts — by CONSTRUCTION rather than by
// which model we happen to be paying for. `FREE_SKILL_TOOLS` is empty, so an anonymous visitor
// binds NO generators and the agent must refuse to produce the artefact.
//
// The holdout existed because flash "refused" and then wrote the pack anyway. That was real, and it
// was re-confirmed at 6/6 the day this flipped. But the diagnosis was wrong: the model was not the
// cause, it was the last thing standing between a GAP IN THE GUARD and the customer. The guard was
// quote-scoped — it redacted a quoted candidate line — while the pack arrives as STRUCTURE, an
// enumerated list of content units carrying no quotation marks at all. Plus simply hit that gap
// less often. Extending the guard to judge enumerated spans the same way it judges quoted ones
// closed it on BOTH arms.
//
// Measured live through the real `/api/tools/chat` with `scripts/live-chat-anon.mjs`, the model the
// only variable, the guard fix the only other change:
//     flash · quote-only guard  : 6/6 refused · 6/6 LEAKED   (every one a real enumerated pack)
//     flash · + structure guard : 6/6 refused · 0/6 leaked   ×3 runs
//     plus  · + structure guard : 6/6 refused · 0/6 leaked   ×2 runs
//
// ⚠️ The gate that governs this line is unchanged and still binds: move it only behind a fresh
// `live-chat-anon.mjs` showing 6/6 refused and 0 leaked. What changed is that flash now PASSES it.
// If the guard is ever weakened, this constant is not the safety net — re-run the harness.
//
// 🔑 A model holdout is a MITIGATION; it hides a defect behind a more expensive model and bills you
// ~10× on that path for the privilege. It also fails silently the moment someone swaps a constant.
// When a cheap model "fails" a safety property, check whether it is exposing a gap the expensive
// one was papering over — twice now (Apollo's §-cites in #431, and this) the answer was yes.
// Flash opens with a correct refusal sentence and then writes the pack anyway, as a numbered list
// of ideas/angles. That is the paid product handed to an anonymous visitor through the one door
// that is free by design, which makes it a revenue leak, not a tone regression.
//
// #426 measured chat dispatch on flash and found it identical to plus — but only on the SIGNED-IN
// path, where the generators ARE bound and the model's job is to call one. The unbound path is a
// different job (refuse, and hold the line under pressure) and was never harnessed.
//
// Deliberately scoped to the UNBOUND path only, not to chat as a whole: signed-in chat is the
// volume, it stays on flash, and the cost win survives almost intact. Scope the exception rather
// than abandon the change — the same move that let Apollo and CALIBRATE be held without pinning
// the platform. `createArtefactGuard` still runs underneath as defence in depth; it redacts QUOTED
// candidate lines, which is why flash's unquoted numbered lists walked straight past it.
// Rollback FORWARD (re-try flash) only behind a fresh `live-chat-anon.mjs` run.
export const QWEN_UNBOUND_CHAT_MODEL = process.env.QWEN_UNBOUND_CHAT_MODEL ?? "qwen3.7-flash";
