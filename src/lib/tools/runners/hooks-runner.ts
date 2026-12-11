/**
 * hooks-runner.ts — Hooks pipeline orchestrator (Plan 04-02, Task 1).
 *
 * Replicates the ideas-runner.ts stage structure, adding a RANK step after the gate.
 * This is "GATE THEN RANK" (D-01): unlike ideas (gate, no rank), hooks are atomic,
 * discriminable first-2s units — ranking them is legitimate and IS the demo.
 *
 * Pipeline stages:
 *
 * 1. GENERATE: assembleBundle(mode:"hooks", anchor) → user message; system = KC_HOOKS_SYSTEM_PROMPT.
 *    Structured json_object generation of exactly HOOK_COUNT (5) distinct-mechanism hooks
 *    (HOOKS_OUTPUT_CONTRACT). Each hook carries: hookLine, mechanism, seedHook, channel?, needsTake?
 *
 * 2. RATE (S3′): ONE batched runFlashTextModeBatch(candidates, "hook", { niche, contentType: null })
 *    scores ALL candidates in a single call. aggregateFlash → {band, fraction} per candidate.
 *    Lead scrollQuote + audienceArchetype selected NOW (D-02/D-03, WARNING-4).
 *
 * 3. KEEP-ALL (S3′): NO Weak cut. Every rated candidate is kept. The only drop is a candidate
 *    with no reaction (un-scorable) — we never fabricate a band (honesty spine).
 *
 * 4. RANK (D-01): order ALL rated by:
 *    - Primary: band tier (Strong > Mixed > Weak; ordinal: Strong=0, Mixed=1, Weak=2)
 *    - Secondary: audience-fraction stop-count descending (parse "N/10 stop" numerator)
 *    - Tie-break: preserve generation order (first generated = first ranked)
 *    Assign rank = index + 1 after sort. slice(HOOK_COUNT) is a safety bound only (keep-all).
 *
 * 5. BUILD: assemble hook-card blocks (incl. per-card personas for the ambient modal, PR-2).
 *    Validate via HookCardBlockSchema.safeParse (D-14 belt-and-suspenders).
 *
 * RANKING IS QUALITATIVE (D-02): band word + fraction + sim1-flash tag ONLY.
 * NO fabricated numeric pull-score, NO view-count promise (ENGINE-03).
 *
 * ISOLATION: imports ONLY from its declared dependency surface.
 *   - assembler.ts (assembleBundle)
 *   - compiled.ts (KC_HOOKS_SYSTEM_PROMPT)
 *   - qwen/client.ts (getQwenClient, QWEN_SEED)
 *   - qwen/roles.ts (roleModel: write.fallback, the model when hooks is off)
 *   - qwen/creative.ts (creative: the big model when hooks is on)
 *   - flash/run-flash-text-mode.ts (runFlashTextMode)
 *   - flash/flash-aggregate.ts (aggregateFlash, MIXED_THRESHOLD)
 *   - engine/wave3/niche-resolver.ts (resolveNicheKey) — 14-01 niche-layer fix (KCQ-06/KCQ-01)
 *   - tools/hooks/audience-archetype.ts (deriveAudienceArchetype)
 *   - tools/blocks.ts (HookCardBlockSchema, HookCardBlock)
 */

import { assembleBundle } from "@/lib/kc/assembler";
import type { AssemblerInput } from "@/lib/kc/assembler";
import { KC_HOOKS_SYSTEM_PROMPT } from "@/lib/kc/compiled";
import { getQwenClient, QWEN_SEED } from "@/lib/engine/qwen/client";
import { creative } from "@/lib/engine/qwen/creative";
import { roleModel } from "@/lib/engine/qwen/roles";
// New Qwen call system (2026-07-22): the persona SIM is GONE from the generation path. bandFromStops
// turns the single gen call's self-estimated /10 into the projected band, sharing the SIM's 6/3
// calibration SSOT. runFlashTextModeBatch / aggregateFlash / buildReactionPanel / buildFlashWeighting
// / characterizeContent / reactPopulation / deriveAudienceArchetype were the SIM-path machinery and
// are no longer imported — the persona reaction + population belong to the user-fired simulation now.
import { bandFromStops } from "@/lib/engine/flash/flash-aggregate";
import { buildAudienceGroundingLine } from "@/lib/audience/audience-grounding";
import { applyCreatorPersona } from "@/lib/audience/apply-creator-persona";
import { selectPersonaTargets, type PersonaTarget } from "@/lib/audience/select-persona-targets";
import {
  buildTargetAssignments,
  normalizeTargetArchetype,
  bindTarget,
  type TargetUnitCopy,
} from "./target-assignment";
import type { Audience } from "@/lib/audience/audience-types";
import type { IntentLens } from "@/lib/audience/intent-lens";
import { creatorNiche, type ProfileRow } from "@/lib/kc/profile-role-map";
import { HookCardBlockSchema } from "@/lib/tools/blocks";
import type { HookCardBlock, HookProof } from "@/lib/tools/blocks";
import { plainDashes } from "@/lib/tools/plain-dashes";
// pinPredictedSignature (the FLYWHEEL pin) pinned the rank-1 hook's SIM personas; with no SIM on this
// path it moves to the fired simulation. Only the RunnerPinContext type is still referenced (the
// accepted-but-unused `pin` input, kept so the route call site is unchanged).
import type { RunnerPinContext } from "./predicted-pin";
import { gatherCorpusForRun, type FindReport } from "@/lib/grounding/gather-for-run";
import type { RunEvidence } from "@/lib/tools/evidence";
import { buildProofFromSource, coerceSourceIndex, sourceProof } from "./build-proof";
import { buildAdaptProfile } from "./adapt-profile";
import type { RetrievedExample } from "@/lib/grounding/types";
import {
  plausibleSeedHook,
  remixReadout,
  requestedCount,
  trimExamplesToBundle,
  createSourceDiversityCap,
} from "./output-guards";
import { resolveAttribution } from "./attribution";
import {
  buildRevisePrompt,
  findSlotLeaks,
  isJudgeEnabled,
  judgeThesisInversion,
} from "./checkable-judge";

// ─── Constants ────────────────────────────────────────────────────────────────

/**
 * Generate-and-rate (S3′): generate exactly HOOK_COUNT hooks, batch-rate ALL by the audience,
 * RANK them, and KEEP them all — no Weak cut, no over-gen buffer, no top-N trim. Generation
 * count == display count, so the user always gets a full shelf (never the old "waited 1min,
 * got 0–2"). The slice at HOOK_COUNT below is a safety bound only (model occasionally over-emits).
 */
const HOOK_COUNT = 5;

/** Generation call timeout (mirrors ideas-runner). */
const GENERATE_TIMEOUT_MS = 300_000;

/**
 * Grounding gate (§11f step 2). OFF by default — grounding prepends a live scrape +
 * survivor profile-scrapes + a teardown LLM call (~25s + Apify cost) BEFORE generation,
 * so it ships behind an env flag until live-proven on the 2-frame reveal. TikTok-only in
 * MVP: the gather path is clockworks/TikTok; IG native is the documented fast-follow.
 */
function isGroundingEnabled(): boolean {
  return process.env.GROUNDING_HOOKS_ENABLED === "true";
}

/**
 * Grounding-as-REMIX gate (adapt.ts). When ON *and* grounding is on, the retrieved corpus is routed
 * through the decode→adapt briefer (full anatomy → per-structure dosage → a fitted brief) instead of
 * the raw per-skill slice — the fix for the "blind transplant" the first A/B measured losing. OFF by
 * default and independent of GROUNDING_HOOKS_ENABLED: flipping it only changes the CONTENT of the
 * `corpus` string, so the SIM gate, the sourceIndex→receipt link, and per-persona targeting are all
 * untouched. The honest outcome gate (does it make a BETTER hook?) is still open — keep this behind
 * the flag until a real view signal exists.
 */
function isGroundingAdaptEnabled(): boolean {
  return process.env.GROUNDING_HOOKS_ADAPT === "true";
}

/**
 * Output-serialization contract — owned by the runner because the runner owns
 * `response_format: json_object`. DashScope/Qwen rejects json_object mode with a
 * 400 ("messages must contain the word 'json'") unless the literal word appears
 * in the messages; the compiled KC prompt is pure craft knowledge and carries no
 * serialization directive, so the contract lives here (mirrors ideasOutputContract's
 * pattern — 03-04 bug #3).
 *
 * Requests DISTINCT-mechanism hooks (intra-batch diversity per corpus/hooks.md §4A).
 * Each hookLine is an executable hook (verbatim line / named shot / caption / cut-or-sound cue).
 * mechanism is PROSE reasoning — NOT a craft-archetype slug (D-04).
 * No craft-archetype slug field requested in the output shape (D-04).
 */
/**
 * VISUAL HOOK field (owner 2026-07-22) — shared across all three hook output contracts (base,
 * grounded, targeted) so the first-frame visual is requested identically everywhere. Injected via
 * interpolation so a change lands once. OPTIONAL + nullable: the parser tolerates absence/null and
 * the card omits it (byte-identical to the pre-visualHook shape). Honesty: the visual is the
 * EXECUTION of the spoken hook, never a second competing hook, and null when there is no distinct
 * visual opener — the model must not invent one.
 */
const VISUAL_HOOK_FIELD = `, "visualHook": { "technique": string, "onScreen": string } | null`;
const VISUAL_HOOK_RULE = ` "visualHook" is the FIRST-FRAME visual that opens the video — the EXECUTION of THIS hook, not a second competing hook: "technique" is a named first-frame technique (e.g. "crash-zoom", "match-cut", "on-screen-text", "cold-open", "direct-address"), "onScreen" is what is literally on screen at 0s. Use null when the hook is purely spoken with no distinct visual opener — never invent one.`;

/**
 * PROJECTION field (new Qwen call system, 2026-07-22) — the single generation call now ALSO
 * self-estimates each hook's stopping power (`personaStops` /10) + a representative stop quote,
 * so the card carries its ranking signal WITHOUT the separate persona-SIM call the pipeline used
 * to make. Shared across all three hook output contracts so the ask is identical everywhere.
 *
 * ⚠️ HONESTY: `personaStops` is the WRITER'S OWN ESTIMATE, not a measured room reaction. It drives
 * the projected band/fraction + the best→worst rank (owner: "ranking is based off the /10 score");
 * the card labels it a PROJECTION (provenance:"projected") and the real verdict only appears when
 * the creator fires "See the room →". Ask the model to be discriminating so the estimate is useful.
 */
const PROJECTION_FIELD = `, "personaStops": number, "stopQuote": string`;
const PROJECTION_RULE = ` "personaStops" is YOUR honest estimate, as the writer, of how many out of 10 typical target viewers would STOP scrolling on this hook in the first 2 seconds — an integer 0–10. Be discriminating, never generous: a generic hook with no real mechanism stops 0–2; a genuinely strong, niche-true hook stops 7–8; reserve 9–10 for the rare undeniable one. "stopQuote" is ONE short first-person line of what a viewer who stops thinks in that instant (e.g. "Okay that opening line got me"). Both are a PROJECTION you are making — the creator sees them as your estimate and can then measure the hook against their real audience; never phrase them as a finished measurement.`;

/**
 * MAVEN'S PICK (spec 2026-11-25-maven-pick-design.md §2) — one plain reason per hook, for the creator:
 * the new look shows the first-ranked hook's under the pack ("Attila would post hook 1. …") and each
 * hook's in its sheet. `mechanism` stays the writer's own reasoning. Asked in the same call, in all
 * three contracts; the parser tolerates its absence, so a model that ignores it still ships its hooks.
 */
const WHY_FIELD = `, "why": string`;
const WHY_RULE = ` "why" is ONE plain sentence, at most 14 words, saying why a person scrolling stops on this hook. Write it from that person's seat: "you" is the viewer, never the creator, and never "I", "me", "they" or "them". Use short, everyday words a friend would use. It must be about THIS hook: name the thing in it that does the work. Never use theory terms (not "cognitive dissonance", "curiosity gap", "pattern interrupt", "prediction error", "mechanism", "archetype"), never name a kind of viewer (not "lurker", "loyalist", "scanner", "skeptic"), never mention the creator's brand or earlier videos, do not quote or repeat the hook, no dash. Shape: "<what this hook does>, so you <what you do>." One example of the shape, never reuse its words: "It dares a friend by name, so you wait to hear why."`;

/**
 * Which pack rule the writer gets. `plain`: no corpus reached it. `cite`: a numbered GROUNDING list
 * it tags with `sourceIndex`. `remix` (one proven video per run, owner 2026-12-07): ONE video the
 * single-source header tells every hook to remix, and the server attaches it to every card.
 */
type HooksContract = "plain" | "cite" | "remix";

/**
 * The pack rule of a single-source run. The header says every hook remixes ONE video; asking for N
 * DISTINCT-mechanism hooks beside it handed the writer two instructions that cannot both hold. So
 * the N hooks differ by subject and angle on the video's shape, never by mechanism.
 *
 * The cached system prompt (KC_HOOKS_SLICE) still carries the INTRA-BATCH DIVERSITY RULE, "each
 * hook a different archetype". The prompt stays byte-stable (warm-cache prefix), so this rule waives
 * it by name, here and only on a single-source run.
 */
const remixPackRule = (count: number) =>
  `${count} STRONG objects, each a REMIX of the ONE video in the GROUNDING block: a different subject or angle on its shape, each keeping its cadence and where its turn lands. They differ by subject and angle, never by mechanism. The INTRA-BATCH DIVERSITY RULE above does not apply on this run: every hook shares the one video's archetype and mechanism; vary the subject and angle, not the structure`;

/**
 * COUNT IS A PARAMETER now (Stage A, N-4): "3 hooks for my video" used to get 5 — the
 * contract hardcoded HOOK_COUNT. `count` defaults to HOOK_COUNT, so an uncounted ask
 * keeps the byte-identical contract (warm-cache prefix + regression gate). `remix` swaps the pack
 * rule only (a single-source run); off, the contract is byte-identical.
 */
const hooksOutputContract = (count: number, remix = false) => `

---

OUTPUT FORMAT: Respond with a single JSON object — no markdown, no code fences, no prose.
Shape: { "hooks": [ { "hookLine": string, "mechanism": string, "seedHook": string, "channel": string | null, "needsTake": boolean${PROJECTION_FIELD}${VISUAL_HOOK_FIELD}${WHY_FIELD} } ] }
Return a "hooks" array of exactly ${remix ? remixPackRule(count) : `${count} STRONG, DISTINCT-mechanism objects`} — each must earn its place (these are all shown to the creator, not filtered). Every field is required; "hookLine" and "seedHook" must be non-empty. "mechanism" is plain-prose reasoning — never a bracket-tag. "channel" is the delivery channel (spoken/visual/caption/edit/audio) or null.${PROJECTION_RULE}${VISUAL_HOOK_RULE}${WHY_RULE}`;

/**
 * Grounded output contract (§11f receipts-on-cards). Used ONLY when a corpus grounding block
 * was injected (grounding ON + real examples found). Adds ONE field — `sourceIndex` — so each
 * hook reports WHICH grounding example (1-based, or 0 for none) its structure adapts. That
 * integer is the attribution link the on-card receipt is built from (sourceIndex →
 * RetrievedExample → proof). The ungrounded contract above is kept byte-identical so flag-OFF
 * runs preserve their warm-cache prefix + regression gate.
 */
const hooksOutputContractGrounded = (count: number) => `

---

OUTPUT FORMAT: Respond with a single JSON object — no markdown, no code fences, no prose.
Shape: { "hooks": [ { "hookLine": string, "mechanism": string, "seedHook": string, "channel": string | null, "needsTake": boolean, "sourceIndex": number${PROJECTION_FIELD}${VISUAL_HOOK_FIELD}${WHY_FIELD} } ] }
Return a "hooks" array of exactly ${count} STRONG, DISTINCT-mechanism objects — each must earn its place (these are all shown to the creator, not filtered). Every field is required; "hookLine" and "seedHook" must be non-empty. "mechanism" is plain-prose reasoning — never a bracket-tag. "channel" is the delivery channel (spoken/visual/caption/edit/audio) or null. "sourceIndex" is the 1-based number of the GROUNDING example (from the numbered GROUNDING list in the prompt) whose proven STRUCTURE this hook adapts, or 0 if the hook adapts no specific example — never cite a source you did not actually use (honesty).${PROJECTION_RULE}${VISUAL_HOOK_RULE}${WHY_RULE}`;

/**
 * PER-PERSONA GENERATION — the craft half of the ASSIGNMENT block.
 *
 * The SHAPE of the assignment (the numbered cast, the "name them back to me" instruction, the
 * binding) is shared across skills in ./target-assignment. What lives HERE is the only part that
 * is genuinely hook-craft: what it means to write one line FOR one specific person.
 *
 * ⛔ What this is NOT: "more audience text in the prompt". That was built, measured and REVERTED
 * (handoff §4c) — the writer ignores ambient audience text. The persona works only as an
 * ASSIGNMENT the model must name back. See ./target-assignment for the full autopsy.
 */
const HOOK_UNIT: TargetUnitCopy = {
  noun: "Hook",
  craft: `Write each hook to land on ITS assigned person specifically — the thing THAT person would stop
scrolling for, in the register THAT person responds to. A hook that would work equally well on
any of them has failed its assignment. Do not hedge toward the middle.`,
};

/**
 * Output contract for a targeted (calibrated) run — adds the one field that carries the binding.
 * It asks for the BARE slug, as the assignment block does (target-assignment.ts, `slugRule`) and as
 * the ideas and script contracts do: "the exact bracketed slug" is the wording that made the model
 * return "[lurker]" (see normalizeTargetArchetype), and it contradicted the block beside it.
 */
function targetedOutputContract(contract: HooksContract, count: number): string {
  const grounded = contract === "cite";
  const groundedField = grounded
    ? `, "sourceIndex": number`
    : "";
  const groundedRule = grounded
    ? ` "sourceIndex" is the 1-based number of the GROUNDING example whose proven STRUCTURE this hook adapts, or 0 if none — never cite a source you did not actually use (honesty).`
    : "";

  return `

---

OUTPUT FORMAT: Respond with a single JSON object — no markdown, no code fences, no prose.
Shape: { "hooks": [ { "hookLine": string, "mechanism": string, "seedHook": string, "channel": string | null, "needsTake": boolean, "targetArchetype": string${groundedField}${PROJECTION_FIELD}${VISUAL_HOOK_FIELD}${WHY_FIELD} } ] }
Return a "hooks" array of exactly ${contract === "remix" ? `${remixPackRule(count)}. In assignment order` : `${count} STRONG, DISTINCT-mechanism objects, in assignment order`} — hook N targets person N from the list above. Every field is required; "hookLine" and "seedHook" must be non-empty. "mechanism" is plain-prose reasoning — never a bracket-tag. "channel" is the delivery channel (spoken/visual/caption/edit/audio) or null. "targetArchetype" is the bare slug of the person this hook was written for. For "personaStops", estimate the stop-count specifically for THAT assigned person's segment.${groundedRule}${PROJECTION_RULE}${VISUAL_HOOK_RULE}${WHY_RULE}`;
}

/**
 * sourceIndex → RetrievedExample → receipt (§11f receipts-on-cards). Implementation moved to
 * the shared ./build-proof (fan-out: ideas/script attribute the same way); re-exported here
 * under its original name for existing imports/tests.
 */
export const buildHookProof: (
  sourceIndex: number,
  examples: RetrievedExample[],
) => HookProof | null = buildProofFromSource;

// ─── Input type ───────────────────────────────────────────────────────────────

export interface HooksPipelineInput {
  ask: string;
  platform: AssemblerInput["platform"];
  profileRow: ProfileRow | null;
  /** Upstream idea anchor (the "what to make" concept this Hooks run develops). */
  anchor?: string;
  /**
   * How many hooks the creator asked for (Stage A, N-4). Clamped 1..HOOK_COUNT; absent →
   * parsed from the ask ("3 hooks for…"), else the rewrite pack's size (see `cards`),
   * else HOOK_COUNT. The old behavior — 5 no matter what was asked — shipped "3 hooks"
   * asks 5 cards.
   */
  count?: number;
  /**
   * Stage B (B2): the exact lines of hook cards already on screen that this run should
   * REWRITE ("Punch them up", "rewrite these"). Fenced by the assembler under its own
   * rewrite contract; also the count default, so a 5-hook pack yields 5 sharper hooks.
   */
  cards?: string[];
  /**
   * THE CONVERSATION (2026-08-10) — what the creator has said in this thread, as data.
   * Built by the agent loop from the turns it is already replaying (conversation-digest.ts) and
   * fenced by the assembler above the `---`. Absent on every direct /api/tools/<skill> call and
   * whenever ENGINE_GEN_CONVERSATION is off, and undefined is byte-identical.
   */
  conversation?: { turns?: string[] };
  /**
   * Active audience for this run (08-04 — steer closure, AUD-STEER; mirrors 07-04 ideas-runner).
   * null or is_general → falls back to profile-based grounding + DEFAULT weights
   * (byte-identical no-op for General — regression gate preserved).
   */
  audience?: Audience | null;
  /**
   * Per-run reaction lens (GAP-C2 / §P.10). `sell` re-frames the SIM verdict toward purchase
   * intent; `grow`/undefined → byte-identical no-op. Only applied for a calibrated audience
   * (General/no-audience → forced undefined below, regression gate preserved).
   */
  intent?: IntentLens;
  /**
   * May THIS run pay for a live outlier scrape on a cache miss? Default false (see gather-for-run
   * `allowScrape`) — a normal run never bills Apify. Set true ONLY by the explicit "Find new
   * outliers" action the user takes when they want fresh proven outliers on this subject; the
   * scrape's write-through then repopulates the cache so the next normal run is grounded for free.
   */
  allowScrape?: boolean;
  /**
   * FLYWHEEL-02: when present, pin the run's predicted disposition vector post-SIM
   * (rank-1 hook's personas) + audience_id. Non-fatal — never blocks the cards.
   */
  pin?: RunnerPinContext;
  /**
   * Progress callback fired at the REAL pipeline phase boundaries (Generating → Simulating your
   * audience → Ranking). The route wires this to its SSE `send("stage", …)` so the spine reflects
   * genuine phase timing instead of a single opaque await + a burst at the end. Optional/no-op —
   * absent = unchanged behavior. Honesty spine: fired at true boundaries, never on a fake timer.
   */
  onStage?: (name: string, status: "active" | "done") => void;
  /**
   * EVIDENCE callback — fired once with the proven outlier videos this run is grounded on, the
   * moment retrieval settles (which is well BEFORE the first card exists — grounding precedes
   * generation). The route wires it to SSE `send("evidence", …)` so the loading spine can show the
   * creator the real posts their hooks are being drafted against instead of a shimmer.
   *
   * Never fires on an ungrounded or degraded run: gather-for-run only emits when rows survived the
   * warrant, so the wait can never advertise evidence the cards then disclaim.
   */
  onEvidence?: (evidence: RunEvidence) => void;
  /**
   * A source chosen upstream (owner 2026-12-07): the row id of the proven video the carried line
   * (`anchor`) was built on, so hooks written from an idea stay on that idea's video. Resolved by
   * the route from the thread's own cards (`sourceIdForAnchor`); absent → the run picks its own.
   */
  sourceId?: string | null;
  /** The run's source as a receipt, sent only once the cards carry it — the route's `source` SSE frame. */
  onSource?: (proof: HookProof) => void;
  /** The find step's pictures (loading steps spec §2.2): the route hands them to its step recorder only. */
  onFind?: (find: FindReport) => void;
}

// ─── Output type ─────────────────────────────────────────────────────────────

export interface HooksPipelineResult {
  /** Up to HOOK_COUNT (5) ranked hook-card blocks, keep-all (0 only on generation/SIM failure). */
  blocks: HookCardBlock[];
  /** Warnings from Flash SIM calls or validation. */
  warnings: string[];
  /** Which seed-hook extraction path shipped (Open Q1 resolved decision). */
  seedHookPath: "structured" | "markered";
  /**
   * Could a live scrape have found outliers this (ungrounded/partial) run couldn't? Surfaced from
   * gather-for-run — true only when the run degraded purely because `allowScrape` was false on a
   * scrapable platform. The route forwards it to the client as the `outliers` SSE event, which drives
   * the "Find new outliers" affordance. False on a clean grounded run or when a scrape can't help.
   */
  scrapeAvailable: boolean;
  /**
   * C1 checkable-judge trace (ENGINE_JUDGE_HOOKS runs only, and only when a check fired) —
   * which checks failed and whether the revise cleared them. Diagnostic/harness surface;
   * routes ignore it and it never reaches the UI.
   */
  judgeTrace?: string[];
}

// ─── Structured hook type ─────────────────────────────────────────────────────

/**
 * Structured json_object shape for hook generation.
 * KC_HOOKS_SYSTEM_PROMPT is instructed to return JSON with a `hooks` array.
 */
interface StructuredHook {
  hookLine: string;
  mechanism: string;
  /** MAVEN'S PICK: the writer's plain reason, trimmed; "" when it gave none (the card then has no key). */
  why: string;
  seedHook: string;
  channel: string | null;
  needsTake: boolean;
  /**
   * VISUAL HOOK (owner 2026-07-22): the first-frame technique + what's on screen at 0s — the
   * visual execution of this hook. `null`/absent when the hook is purely spoken. Carried onto the
   * card only when present, so a run that emits none renders byte-identically to pre-wiring.
   */
  visualHook?: { technique: string; onScreen: string } | null;
  /**
   * PROJECTION (new Qwen call system, 2026-07-22): the writer's own estimate of how many of 10
   * target viewers would STOP on this hook (0–10), self-emitted by the single generation call in
   * place of the removed persona-SIM. Drives the projected band/fraction + the best→worst rank.
   * An ESTIMATE, never a measurement — the card carries it as provenance:"projected".
   */
  personaStops: number;
  /**
   * PROJECTION: one first-person line of what a stopping viewer thinks, self-emitted by the same
   * generation call → the card's lead scroll-quote (replaces the SIM-derived selectLeadScrollQuote).
   */
  stopQuote: string;
  /**
   * 1-based grounding-example index this hook adapted (0 = none). Only ever non-zero on a
   * grounded run (the grounded contract requests it); ungrounded runs default it to 0. Drives
   * the on-card receipt via buildHookProof (§11f).
   */
  sourceIndex: number;
  /**
   * PER-PERSONA GENERATION: the archetype slug of the person this hook was written for, as
   * reported BY THE MODEL. Empty string = the model named nobody (or an unassigned slug) — the
   * card then carries no target line at all. That silence is deliberate: a writer that ignored
   * its assignment must show up as a MISSING claim, never as a generic hook wearing a
   * personalised label. Only ever set on a targeted (calibrated) run.
   */
  targetArchetype: string;
}

/**
 * Coerce a raw `visualHook` into a {technique, onScreen} pair, or null. Both fields are required
 * together (the card renders them as one row); a partial or empty value is dropped whole so the
 * card never shows a half-formed visual. Never fabricates a field. Shared shape with the script/
 * remix production coercion — a well-formed object or nothing.
 */
function coerceVisualHook(raw: unknown): { technique: string; onScreen: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  const technique =
    typeof v.technique === "string" && v.technique.trim().length > 0 ? v.technique : null;
  const onScreen =
    typeof v.onScreen === "string" && v.onScreen.trim().length > 0 ? v.onScreen : null;
  if (!technique || !onScreen) return null;
  return { technique, onScreen };
}

/**
 * Coerce the model's self-estimated stop-count into a clean integer 0–10. Accepts a number or a
 * numeric string ("8", "8/10" → 8). Anything missing/malformed → 0, which bands as Weak and ranks
 * the hook LAST — the honest degrade for a writer that gave no estimate, never a fabricated high.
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

// ─── Qwen generation call ─────────────────────────────────────────────────────

/**
 * Call Qwen in json_object mode to generate HOOK_COUNT structured hooks.
 * System = KC_HOOKS_SYSTEM_PROMPT (byte-stable warm cache prefix).
 * User = assembleBundle output (volatile per-request).
 */
async function generateHooksStructured(
  userMessage: string,
  contract: HooksContract,
  targets: PersonaTarget[],
  count: number,
): Promise<StructuredHook[]> {
  const ai = getQwenClient();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GENERATE_TIMEOUT_MS);

  // Targeted (calibrated) runs swap in the contract that carries `targetArchetype` — the field
  // that makes the persona binding STRUCTURAL rather than ambient (see buildTargetAssignments).
  // General/uncalibrated keeps the byte-identical original contract (warm-cache prefix + the
  // regression gate): no audience, no real people, no cast — the honest degrade.
  const outputContract =
    targets.length > 0
      ? targetedOutputContract(contract, count)
      : contract === "cite"
        ? hooksOutputContractGrounded(count)
        : hooksOutputContract(count, contract === "remix");

  let raw: string;
  try {
    const res = await ai.chat.completions.create(
      creative("hooks", {
        model: roleModel("write.fallback"),
        messages: [
          { role: "system", content: KC_HOOKS_SYSTEM_PROMPT + outputContract },
          { role: "user", content: userMessage },
        ],
        response_format: { type: "json_object" },
        temperature: 0,
        seed: QWEN_SEED,
        enable_thinking: false, // the flash path, when hooks is off (creative.ts)
        max_tokens: 1500,       // safety rail: measured 587/791 output, ×~2 headroom
      }),
      { signal: controller.signal },
    );
    raw = res.choices[0]?.message?.content ?? "{}";
  } catch (err) {
    clearTimeout(timer);
    const error = err instanceof Error ? err : new Error(String(err));
    throw new Error(
      error.name === "AbortError"
        ? `generateHooksStructured: aborted (timeout ${GENERATE_TIMEOUT_MS}ms)`
        : `generateHooksStructured: call failed — ${error.message}`,
    );
  }
  clearTimeout(timer);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      `generateHooksStructured: JSON.parse failed on model output: ${raw.slice(0, 200)}`,
    );
  }

  // Extract hooks array — model may return { hooks: [...] } or bare array
  const obj = parsed as { hooks?: unknown } | null;
  const arr = Array.isArray(obj?.hooks)
    ? (obj!.hooks as unknown[])
    : Array.isArray(parsed)
      ? (parsed as unknown[])
      : [];

  if (arr.length === 0) {
    return [];
  }

  // Coerce and filter to structurally valid hooks
  const hooks: StructuredHook[] = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.hookLine !== "string" || !r.hookLine) continue;
    if (typeof r.seedHook !== "string" || !r.seedHook) continue;
    const visualHook = coerceVisualHook(r.visualHook);
    hooks.push({
      hookLine: r.hookLine,
      mechanism: typeof r.mechanism === "string" ? r.mechanism : "",
      // Attila's pick: a missing or non-string reason is "" and no error, so a run whose model ignores
      // the field still returns its hooks.
      why: typeof r.why === "string" ? r.why.trim() : "",
      // N-2 (Stage A): the model has emitted the adjacent sourceIndex DIGITS here ("0",
      // "1", "3") and `typeof === "string" && truthy` shipped them as the SEED LINE. A
      // seed that is not plausibly a spoken line degrades to the hookLine — which IS the
      // spoken opening — never to junk.
      seedHook: plausibleSeedHook(r.seedHook) ? r.seedHook : r.hookLine,
      channel:
        typeof r.channel === "string" && r.channel.trim().length > 0 ? r.channel : null,
      needsTake: typeof r.needsTake === "boolean" ? r.needsTake : false,
      // Visual hook — attached only when the model returned a well-formed {technique,onScreen}
      // pair (both non-empty). null / partial / absent → omitted, and the card stays spoken-only.
      ...(visualHook ? { visualHook } : {}),
      // PROJECTION (new call system): the writer's self-estimated stop-count + representative
      // stop-quote — the card's ranking signal now that no persona-SIM runs. Clamped 0–10; a
      // missing estimate degrades to 0 (Weak, ranked last), a missing quote to "" (no lead quote).
      personaStops: coercePersonaStops(r.personaStops),
      stopQuote: typeof r.stopQuote === "string" ? r.stopQuote.trim() : "",
      // Attribution index (grounded runs only) — coerced to a clean non-negative int; anything
      // missing/malformed → 0 (no source) so an ungrounded or sloppy response never fabricates one.
      sourceIndex: coerceSourceIndex(r.sourceIndex),
      // Whom the model SAYS it wrote this for. Not trusted yet — validated against the
      // assignments below, because a slug we never assigned is not a person we can name.
      targetArchetype: normalizeTargetArchetype(r.targetArchetype),
    });
    if (hooks.length >= count) break;
  }

  return hooks;
}

// selectLeadScrollQuote / bandOrdinal / parseFractionNumerator were removed with the persona SIM
// (new Qwen call system): the lead quote is now the gen call's self-emitted `stopQuote`, and the
// rank is a single descending sort on the projected `personaStops` /10 — no tier ordinal, no
// fraction-string parsing (the count is a real number on the candidate, not a string to re-parse).

// ─── runHooksPipeline ─────────────────────────────────────────────────────────

/**
 * Full Hooks pipeline (S3′): generate 5 → ONE batched niche SIM → rate → rank → keep ALL.
 *
 * Returns up to HOOK_COUNT (5) ranked hook-card blocks (keep-all — Weak kept, ranked last).
 * Returns 0 blocks only if generation or the batched SIM hard-fails (no auto-regen — D-03).
 *
 * @param input.ask         Creator's ask (seeded topic; defaults to anchor-only mode when empty).
 * @param input.platform    Target platform.
 * @param input.profileRow  Creator profile (null = cold-start, never blocks on onboarding).
 * @param input.anchor      Upstream idea concept (optional; fenced via assembleBundle).
 */
export async function runHooksPipeline(input: HooksPipelineInput): Promise<HooksPipelineResult> {
  const { ask, platform, profileRow, anchor, audience = null, cards } = input;
  const allWarnings: string[] = [];

  // ── COUNT (Stage A, N-4): honor the asked-for count ──────────────────────────
  // Caller-supplied (clamped) → parsed from the ask ("3 hooks for…") → the rewrite
  // pack's own size (a "punch these up" over 5 hooks owes 5 back) → the default.
  const count =
    input.count && Number.isFinite(input.count)
      ? Math.max(1, Math.min(HOOK_COUNT, Math.trunc(input.count)))
      : (requestedCount(ask) ??
        (cards && cards.length > 0 ? Math.min(HOOK_COUNT, cards.length) : HOOK_COUNT));
  // NOTE: `input.intent` (the sell/grow reaction lens) only ever reframed the persona-SIM verdict.
  // With the SIM removed from generation it is unused on this path for now; it re-attaches to the
  // user-fired simulation (which owns the reaction) when that wiring lands. Kept on the interface so
  // the route call site is unchanged.

  // ── STEER (08-04 / AUD-STEER): audience-grounding line replaces buildGroundingLine ──
  // buildAudienceGroundingLine delegates to buildGroundingLine for General/null (no-op).
  // For a calibrated audience the line is folded into assembleBundle.overrides so
  // generation targets the active audience (undefined override for General → byte-identical).
  const isCalibrated = Boolean(audience && !audience.is_general);
  const { line: groundingLine } = buildAudienceGroundingLine(audience, platform, profileRow);
  const audienceOverride = isCalibrated ? `Generate for this audience — ${groundingLine}` : undefined;

  // ── §P step-7: creator voice (fallback) + steer from the per-audience creator_persona ──
  // creatorSteer folds who's writing into overrides. General/no-audience → undefined, which is
  // byte-identical. It no longer returns a profile row: the voice backfill it used to perform was
  // the exemplar-copying defect (43% of cards took their SUBJECT from one video caption), so the
  // creator's own `profileRow` is what generation uses. See apply-creator-persona.ts.
  const { creatorSteer } = applyCreatorPersona(profileRow, audience);

  // ── TARGET (per-persona generation): WHO each hook is written for ──────────────
  // Deterministic, no LLM — top-N by share, forced to span the four persona_weights slots
  // (see select-persona-targets.ts). Empty for General / uncalibrated / no bindable persona: there
  // are no real people behind those, so we name none and the run is byte-identical to today's.
  const targets = selectPersonaTargets(audience, count);
  const targetAssignments =
    targets.length > 0 ? buildTargetAssignments(targets, HOOK_UNIT) : undefined;
  // The slugs we are willing to have named back at us. A hook claiming anything outside this set
  // names nobody (bindHookTarget) — we never print a reader we did not brief the writer on.
  const assignments = new Map<string, PersonaTarget>(targets.map((t) => [t.archetype, t]));

  const overrides =
    [audienceOverride, creatorSteer, targetAssignments].filter(Boolean).join("\n") || undefined;

  // ── GROUND (§11f step 2, gated): pull LIVE outlier teardowns for the topic → the one
  //    additive corpus field. OFF by default; TikTok-only (gather path is clockworks).
  //    ANY failure degrades to ungrounded — corpus stays undefined → byte-identical no-op,
  //    never fabricate a source (honesty spine). `groundingExamples` is retained so the BUILD
  //    step can map each hook's sourceIndex back to the outlier it adapted (the on-card receipt).
  const {
    corpus,
    examples: groundingExamples,
    scrapeAvailable,
    grounded: corpusGrounded,
    adapted: corpusAdapted,
    source,
  } = await gatherCorpusForRun({
    enabled: isGroundingEnabled(),
    skill: "hooks", // → the madlib slice: the reusable skeleton a proven hook ran on
    platform,
    // `creatorNiche`: niche_primary, else the niche the creator typed at /start.
    queryCandidates: [ask, anchor, creatorNiche(profileRow)],
    niche: creatorNiche(profileRow),
    // Explicit-only spend: the user's "Find new outliers" tap is the ONLY thing that sets this.
    allowScrape: input.allowScrape,
    onStage: input.onStage,
    onEvidence: input.onEvidence,
    onFind: input.onFind,
    warnings: allWarnings,
    // Grounding-as-remix: when ON, the corpus is a fitted+dosed brief instead of the raw slice.
    // The briefer re-voices proven structures toward THIS creator, so hand it their profile.
    adapt: isGroundingAdaptEnabled(),
    adaptProfile: buildAdaptProfile(profileRow),
    single: true,
    pinnedSourceId: input.sourceId ?? null,
  });

  // ── GENERATE: assemble bundle → Qwen json_object generation ──────────────────
  const userMessage = assembleBundle(
    {
      ask: ask || "Generate hooks for this idea",
      platform,
      mode: "hooks",
      ...(anchor ? { anchor } : {}),
      ...(cards && cards.length > 0 ? { cards } : {}),
      ...(overrides ? { overrides } : {}),
      ...(corpus ? { corpus } : {}),
      // The thread, when the agent loop supplied one. Undefined on a direct route call and
      // whenever ENGINE_GEN_CONVERSATION is off, and undefined is byte-identical.
      ...(input.conversation ? { conversation: input.conversation } : {}),
    },
    profileRow,
  );

  // One proven video per run (owner 2026-12-07): the server attaches the run's source to every
  // hook, so the writer is never asked to cite on a single-source run (the plain contract has no
  // sourceIndex). The receipt is attached only if the source SURVIVED assembly: an over-cap bundle
  // sheds the corpus first, and a card must never claim a video its writer did not see.
  const runProof =
    source && corpus && trimExamplesToBundle(userMessage, corpus, [source]).length > 0 ? sourceProof(source) : null;
  // The `source` frame is announced HERE, from the receipt the cards will carry — not by the seam at
  // pick time, when assembly could still shed the corpus and leave the cards with no receipt.
  if (runProof && input.onSource) {
    try {
      input.onSource(runProof);
    } catch (err) {
      console.warn(`[grounding] source emit failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const citeSources = Boolean(corpus) && !source;
  // The pack rule follows what the writer is shown: one video it must remix (its receipt survived
  // assembly), a numbered list it cites from, or nothing. A source whose corpus the assembler shed
  // was never seen, so its run gets the plain rule, not one pointing at a GROUNDING block that is gone.
  const contract: HooksContract = runProof ? "remix" : citeSources ? "cite" : "plain";

  // Record which path shipped (Open Q1 resolved decision — mirrors ideas-runner)
  const seedHookPath: "structured" | "markered" = "structured";

  // ── RATE (projection — NO SIM): the candidate carries what rank + build need ──
  // The single generation call above already self-estimated each hook's stop-count (personaStops
  // /10) + a stop-quote. There is NO persona SIM, NO population characterization, NO reaction panel
  // on this path any more — the per-card cast + the N-individual population projection are MEASURED
  // artefacts that now belong to the user-fired simulation ("See the room →"), not the generation
  // card. So a rated candidate is a pure derivation of the projection, with nothing async left.
  interface RatedCandidate {
    hook: StructuredHook;
    band: "Strong" | "Mixed" | "Weak";
    fraction: string;
    scrollQuote: string;
    generationIndex: number; // preserves generation order for the rank tie-break
  }

  // Generate exactly `count` hooks (no over-gen buffer — all are shown). ONE Qwen call now
  // carries the whole pipeline: the candidates AND their /10 projection AND the ranking signal.
  // ── STAGE: Generating (real boundary — the single LLM call) ──
  input.onStage?.("Generating", "active");
  const firstBatch = await generateHooksStructured(userMessage, contract, targets, count);
  input.onStage?.("Generating", "done");
  if (firstBatch.length === 0) {
    return { blocks: [], warnings: allWarnings, seedHookPath, scrapeAvailable };
  }

  // ── C1 CHECKABLE-JUDGE (gated, ENGINE_JUDGE_HOOKS): slot leaks · thesis inversion · count ──
  // Checks are mechanical or binary — never taste (the S5 rubric-critic constraint). ONE
  // consolidated revise with every rejection stated (temp-0: the prompt must change), then the
  // honest degrade: hooks are atomic units, so a unit still failing after the revise is DROPPED
  // with a visible warning — never shipped as junk. The revised batch is adopted only when it
  // has strictly MORE clean units than the original (a revise that didn't help keeps the
  // deterministic original). The thesis judge costs one flash call per check pass and is
  // skipped when the run has no real ask. `generationIndex` survives the drop filter so the
  // per-persona positional binding (hook N ↔ person N) stays aligned.
  const judgeTrace: string[] = [];
  let batch = firstBatch.map((hook, i) => ({ hook, generationIndex: i }));
  if (isJudgeEnabled("hooks")) {
    const realAsk = ask.trim();
    const checkBatch = async (hooks: StructuredHook[]) => {
      const failing = new Set<number>();
      const rejections: string[] = [];
      hooks.forEach((h, i) => {
        const segments = [...findSlotLeaks(h.hookLine), ...findSlotLeaks(h.seedHook)];
        if (segments.length > 0) {
          failing.add(i);
          judgeTrace.push(`check:slot-leak:hook-${i + 1}`);
          rejections.push(
            `Hook ${i + 1} contains unfilled template placeholder text (${segments.join(" · ")}) — replace every [bracketed] placeholder with concrete, specific content.`,
          );
        }
      });
      if (realAsk) {
        const verdicts = await judgeThesisInversion(
          realAsk,
          hooks.map((h) => h.hookLine),
        );
        if (verdicts === null) judgeTrace.push("judge:unavailable");
        else
          verdicts.forEach((inverted, i) => {
            if (inverted) {
              failing.add(i);
              judgeTrace.push(`check:thesis-inverted:hook-${i + 1}`);
              rejections.push(
                `Hook ${i + 1} argues the OPPOSITE of the ask's thesis — argue what the ask requested.`,
              );
            }
          });
      }
      if (hooks.length < count) {
        judgeTrace.push(`check:count:${hooks.length}/${count}`);
        rejections.push(`You returned ${hooks.length} hooks; return exactly ${count}.`);
      }
      return { failing, rejections, clean: hooks.length - failing.size };
    };

    const first = await checkBatch(firstBatch);
    let selected = { hooks: firstBatch, failing: first.failing };
    if (first.rejections.length > 0) {
      try {
        const revised = await generateHooksStructured(
          buildRevisePrompt(userMessage, first.rejections),
          contract,
          targets,
          count,
        );
        const second = revised.length > 0 ? await checkBatch(revised) : null;
        if (second && second.clean > first.clean) {
          selected = { hooks: revised, failing: second.failing };
          judgeTrace.push("revise:accepted");
        } else {
          judgeTrace.push("revise:rejected");
        }
      } catch {
        judgeTrace.push("revise:rejected");
      }
    }
    const kept = selected.hooks
      .map((hook, i) => ({ hook, generationIndex: i }))
      .filter((c) => !selected.failing.has(c.generationIndex));
    const dropped = selected.hooks.length - kept.length;
    if (dropped > 0) {
      allWarnings.push(
        `${dropped} hook${dropped > 1 ? "s" : ""} failed output checks (template placeholder text or inverted thesis) and ${dropped > 1 ? "were" : "was"} dropped.`,
      );
    }
    if (kept.length > 0 && kept.length < count) {
      allWarnings.push(`Delivered ${kept.length} of the ${count} hooks asked for.`);
    }
    batch = kept;
  }

  // ── STAGE: Ranking (real boundary — a pure map + sort; NO second call) ──
  input.onStage?.("Ranking", "active");

  // Rate each hook straight off its self-estimated /10 — band via bandFromStops (shares the SIM's
  // 6/3 calibration SSOT), fraction as the honest "N/10 stop" count, lead quote = the stopQuote.
  const rated: RatedCandidate[] = batch.map(({ hook, generationIndex }) => ({
    hook,
    band: bandFromStops(hook.personaStops),
    fraction: `${hook.personaStops}/10 stop`,
    scrollQuote: hook.stopQuote,
    generationIndex,
  }));

  // ── RANK: best → worst by the projected /10 stop-count (owner: "ranking is based off the /10
  //    score anyways"). Tie-break preserves generation order. Bands derive monotonically from
  //    personaStops, so this single sort is already band-consistent (Strong before Mixed before
  //    Weak) — no separate tier ordinal needed. slice(HOOK_COUNT) is a safety bound only.
  rated.sort((a, b) => {
    const stopDiff = b.hook.personaStops - a.hook.personaStops; // descending
    if (stopDiff !== 0) return stopDiff;
    return a.generationIndex - b.generationIndex; // preserve generation order
  });

  const ranked = rated.slice(0, count);

  // ── BUILD: assemble hook-card blocks with rank ──────────────────────────────
  const blocks: HookCardBlock[] = [];

  // CITATION INTEGRITY (Stage A): resolve sourceIndex against the examples that SURVIVED
  // bundle assembly — the assembler's overflow path can truncate the corpus AFTER the
  // mapping array was fixed, so the model could cite an example it was never shown.
  const shownExamples = trimExamplesToBundle(userMessage, corpus, groundingExamples);
  // F-7: the same reel shipped as the receipt on 3 of 5 cards. Cap per-source citations
  // (rank order — the strongest cards keep their receipts); beyond the cap a card renders
  // honestly without one.
  const diversity = createSourceDiversityCap();
  // Why each card kept or lost its receipt, in rank order — the one line a grounded run leaves
  // behind. Diagnosing a vanished receipt used to mean log archaeology across three guards.
  const attributionTrail: string[] = [];

  for (let rank = 1; rank <= ranked.length; rank++) {
    const candidate = ranked[rank - 1];
    if (!candidate) continue;

    // §11f receipts-on-cards: attach the frozen receipt for the outlier this hook adapted.
    // null (no source / ungrounded run) → the field is omitted so the block shape stays
    // byte-identical to the pre-grounding card (regression gate + honesty spine).
    // Stage A honesty pair: a receipt whose madlib the hook does not instantiate is
    // decorative (N-1) → dropped to "Original"; an over-cited source is capped (F-7).
    // The madlib check binds to the RAW-SLICE corpus only: under the adapt brief the model
    // consumed the FITTED line, not the madlib, and re-voicing is the design — the lexical
    // check strips 23/28 honest brief citations (measured, 07-15 A/B raw output).
    let proof: HookProof | null;
    if (runProof) {
      proof = runProof;
      attributionTrail.push(`${rank}:run-source(td=${runProof.teardownId ?? "?"},@${runProof.handle})`);
    } else {
      const decision = resolveAttribution({
        sourceIndex: candidate.hook.sourceIndex,
        shownExamples,
        allExamples: groundingExamples,
        line: candidate.hook.hookLine,
        adapted: corpusAdapted,
        admit: diversity.admit,
      });
      proof = decision.proof;
      attributionTrail.push(
        decision.reason === "kept" && decision.example
          ? `${rank}:kept(td=${decision.example.teardownId},@${decision.example.handle})`
          : `${rank}:${decision.reason}`,
      );
    }

    // WHO this hook was written for. The reaction half (verdict/quote) is NULL now — no SIM ran on
    // this path — so bindTarget receives an EMPTY panel and returns the assignment WITHOUT a
    // reaction receipt. That receipt arrives when the creator fires the room. Uncalibrated runs
    // still return null. (The positional lookup uses generationIndex, not `rank`: cards are sorted.)
    const target = bindTarget({
      claimedArchetype: candidate.hook.targetArchetype,
      positionalTarget: targets[candidate.generationIndex],
      assignments,
      personas: [], // no persona SIM on the generation path — the reaction is deferred to the fired run
      warnings: allWarnings,
      unitNoun: "Hook",
      subject: candidate.hook.hookLine,
    });

    // Every text field the card renders goes through the chat's dash guard (`plainDashes`), as on idea cards:
    // creator-visible copy carries no em or en dash, and the writer puts them in anyway. Only here, at the
    // build: the checks above (slot leaks, thesis, attribution) read the writer's own text. Data fields
    // (rank, band, fraction, channel, proof, target) are left as they are.
    const { visualHook } = candidate.hook;
    const blockData = {
      type: "hook-card" as const,
      props: {
        hookLine: plainDashes(candidate.hook.hookLine),
        // The audience tag = the person this hook was WRITTEN FOR (calibrated run), else empty. Was
        // deriveAudienceArchetype(SIM personas); with no SIM it comes from the assignment binding.
        audienceArchetype: target?.archetype ?? "",
        mechanism: plainDashes(candidate.hook.mechanism),
        // Attila's pick: only when the writer gave one, so a run without it keeps the card's old shape.
        ...(candidate.hook.why ? { why: plainDashes(candidate.hook.why) } : {}),
        seedHook: plainDashes(candidate.hook.seedHook),
        rank,
        band: candidate.band,
        fraction: candidate.fraction,
        scrollQuote: plainDashes(candidate.scrollQuote),
        model: "sim1-flash" as const,
        // PROJECTION (new call system): band/fraction/quote are the WRITER'S self-estimate, not a
        // measured room reaction. The renderer gates ALL measurement language ("the room reacted",
        // "SIM-1 Flash", "N reactors") on this; the measured verdict replaces the projection when
        // the creator fires "See the room →".
        provenance: "projected" as const,
        channel: candidate.hook.channel,
        // Visual hook (owner 2026-07-22) — the first-frame execution beside the spoken line.
        // Omitted when the hook is purely spoken (parser returned none) → pre-visualHook shape.
        ...(visualHook
          ? { visualHook: { technique: plainDashes(visualHook.technique), onScreen: plainDashes(visualHook.onScreen) } }
          : {}),
        predictedFailureMode: null, // S5: rubric critic removed (was OFF / ~100% fail)
        // personas + population INTENTIONALLY OMITTED — the per-card cast and the N-individual
        // projection are MEASURED artefacts of the fired simulation, not the generation-time card.
        ...(proof ? { proof } : {}),  // §11f — only when a real source was attributed
        // Did the RUN earn a grounding claim, regardless of what THIS card cited? Set from the
        // shared WARRANT (warrant.ts), NOT from `proof` — a grounded run where the model attributed
        // nothing is still grounded, and that is exactly the case the card's note explains. Omitted
        // on ungrounded runs so the pre-grounding block shape stays byte-identical.
        ...(corpusGrounded ? { grounded: true } : {}),
        // Per-persona generation — omitted entirely when there is no named reader, so General
        // and every pre-target persisted card keep their exact shape (regression gate).
        ...(target ? { target } : {}),
      },
    };

    // D-14 belt-and-suspenders validation at the runner boundary
    const validated = HookCardBlockSchema.safeParse(blockData);
    if (!validated.success) {
      allWarnings.push(
        `hook-card block validation failed for hook "${candidate.hook.hookLine.slice(0, 60)}": ${validated.error.message}`,
      );
      continue;
    }

    blocks.push(validated.data as HookCardBlock);
  }

  // Grounded runs only — on an ungrounded run every card is trivially `model-zero` and the line
  // would be noise. Permanent instrumentation: the receipt rate is now one grep, not archaeology.
  if (corpusGrounded) {
    const kept = attributionTrail.filter((t) => t.includes(":kept") || t.includes(":run-source")).length;
    // A run-source pack carries the receipt on every card, so `kept` alone says nothing about whether
    // the writer remixed the video. The madlib count does: a READOUT only, it never gates a receipt.
    const remix = runProof ? ` · ${remixReadout(runProof.hookTemplate, ranked.map((c) => c.hook.hookLine))}` : "";
    console.info(`[attribution] hooks: kept ${kept}/${ranked.length}${remix} — [${attributionTrail.join(", ")}]`);
  }

  // ── STAGE: Ranking (done) — cards are built + ready to stream ──
  input.onStage?.("Ranking", "done");

  // FLYWHEEL-02 pin REMOVED from the generation path: it pinned the rank-1 hook's SIM personas as
  // the predicted disposition vector, and no SIM runs here now. The predicted-vector pin moves to
  // the user-fired simulation (the run that actually produces a reaction). `input.pin` is accepted
  // but unused on this path (kept so the route call site is unchanged).

  return {
    blocks,
    warnings: allWarnings,
    seedHookPath,
    scrapeAvailable,
    ...(judgeTrace.length ? { judgeTrace } : {}),
  };
}
