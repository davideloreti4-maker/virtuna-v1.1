/**
 * Block schemas + TypeScript types for the typed-block renderer system (THREAD-04).
 *
 * Each block is shaped { type: z.literal(...), props: z.object({...}) }.
 * These schemas are the SSOT consumed by:
 *  - block-registry.ts (schema + validation SSOT, server-importable)
 *  - message-blocks.tsx (renderer wiring + re-validate on rehydration, D-14)
 *  - the generative runners (per-block safeParse at the build boundary, e.g. HookCardBlockSchema)
 *
 * Design constraints:
 *  - BandBlock carries NO numeric score (D-02/D-11 honesty spine).
 *  - BandBlock carries a model tag (sim1-flash | sim1-max) for provenance (D-10).
 *  - PersonasBlock shape matches the exact {archetype, verdict, quote} D-03 spec.
 */

import { z } from "zod";
import { HookProofSchema, type HookProof } from "./proof-schema";
import { SKILL_INPUT_ACTIONS } from "./skill-capabilities";
import { MAX_WEB_SOURCES, MAX_WEB_SOURCE_URL, hostOf, type WebSource } from "./web-sources";
import type { RetrievedExample } from "@/lib/grounding/types";
import {
  ProfileReadBlockSchema,
  ReactionDistributionBlockSchema,
  PredictionGaugeBlockSchema,
  VideoTestCardBlockSchema,
} from "./profile-blocks";

// Re-export the sibling-module schemas + types so existing `@/lib/tools/blocks` import
// sites keep working (the schemas live in profile-blocks.ts to keep this file under the
// 500-line project limit). Additive, no behavior change.
export {
  ProfileReadBlockSchema,
  ReactionDistributionBlockSchema,
  PredictionGaugeBlockSchema,
  VideoTestCardBlockSchema,
} from "./profile-blocks";
export type {
  ProfileReadBlock,
  ReactionDistributionBlock,
  PredictionGaugeBlock,
  VideoTestCardBlock,
} from "./profile-blocks";

// ─── Markdown block ───────────────────────────────────────────────────────────

/** Stage B (B2): caps on a rewrite pack (a chip's `cards`) — mirrors the assembler's max of 6 fenced lines. */
export const MAX_CARDS = 6;
export const CARD_LINE_CAP = 500;

/**
 * One pick in an answer to an ask-back panel (Part 2): which question (by index), the options picked (by index),
 * and what was typed under "Other". The `answer` a user row carries (below) and the client's request body share it.
 * Defined here, before the markdown block that holds it; its type is exported with the ask-user block further down.
 */
const AskPickSchema = z.object({
  q: z.number().int().min(0).max(2),
  options: z.array(z.number().int().min(0).max(3)).max(4),
  other: z.string().max(500).optional(),
});

export const MarkdownBlockSchema = z.object({
  type: z.literal("markdown"),
  props: z.object({
    text: z.string(),
    // Provenance marker. Set to "chat-agent" ONLY by the chat route's CHAT_AGENT_DISPATCH branch
    // (server-side, flag-on) so a reloaded thread can tell it was produced by chat-as-agent and
    // render as ONE ordered stream in the chat view. Optional + non-strict-safe: absent on every
    // existing block and every flag-off write, so rehydration of old threads is byte-identical.
    origin: z.string().optional(),
    // On an assistant text only (Part 2 follow-up, CHAT_ROUTER): the text of a routed run whose message also asked
    // a question (`alsoAnswer`), so it is that question's answer, drawn under the cards; any other prose in a run
    // turn is narration and stays hidden. Absent on every other block, so old threads re-parse byte-identical.
    sideAnswer: z.literal(true).optional(),
    // Chat regenerate and edit (spec 2026-12-07-chat-regenerate-edit §4.1): on a user row only, the
    // `messages.id` of the question this one replaces (a Try again or an Edit). Declared, or the
    // rehydration re-parse would strip it.
    replaces: z.string().uuid().optional(),
    // On a user row only (final review 2026-12-08): the chip this question was sent with, its skill and
    // Stage B riders as the chat route took them, so a Try again of it (same words) re-runs the chip
    // as it was asked. Absent on a typed question and on every older row.
    chip: z
      .object({
        skill: z.string().max(32),
        anchor: z.string().max(5000).optional(),
        cards: z.array(z.string().max(CARD_LINE_CAP)).max(MAX_CARDS).optional(),
      })
      .optional(),
    // On a user row only (Part 2): the ask-back panel this message answers, and the picks. Read by the route
    // (which option ran) and the thread (the panel shows as answered). Absent on every other row.
    answer: z
      .object({
        askId: z.string().uuid(),
        picks: z.array(AskPickSchema).min(1).max(3),
      })
      .optional(),
  }),
});

export type MarkdownBlock = z.infer<typeof MarkdownBlockSchema>;

// ─── Band block ───────────────────────────────────────────────────────────────
// D-02: band word + audience fraction only — NO 0-100 number (D-11 honesty spine).
// D-10: model tag lives ON the block so provenance survives scroll-away.
// D-10: Flash and Max MUST use distinct band styling (enforced in band-block.tsx).

export const BandBlockSchema = z.object({
  type: z.literal("band"),
  props: z.object({
    band: z.enum(["Strong", "Mixed", "Weak"]),
    fraction: z.string(),                            // e.g. "6/10 stop"
    model: z.enum(["sim1-flash", "sim1-max"]),       // provenance tag (D-10)
  }),
});

export type BandBlock = z.infer<typeof BandBlockSchema>;

// ─── Personas block ───────────────────────────────────────────────────────────
// D-03: each persona returns a stop/scroll verdict + a first-person voice quote.
// This is also the exact data shape custom personas will emit later (v6.1+, D-05).

// Shared reaction-persona shape (D-03) — the exact {archetype, verdict, quote} a SIM
// emits. Reused by PersonasBlock AND the per-card optional `personas` field (S3′) so a
// generated card carries its own 10-persona reaction → the ambient modal reads it with
// NO extra /api/tools/react call (modal wiring lands in PR-2, UI lane).
export const ReactionPersonaSchema = z.object({
  archetype: z.string(),
  verdict: z.enum(["stop", "scroll"]),
  quote: z.string().min(1).max(160),
});

export type ReactionPersona = z.infer<typeof ReactionPersonaSchema>;

export const PersonasBlockSchema = z.object({
  type: z.literal("personas"),
  props: z.object({
    personas: z.array(ReactionPersonaSchema),
  }),
});

export type PersonasBlock = z.infer<typeof PersonasBlockSchema>;

// ─── Idea-card block ──────────────────────────────────────────────────────────
// D-10: schema-validated idea card carrying the concept anatomy + embedded Flash
// band signal. No model-generated UI — the model emits these props only; the
// IdeaCardRenderer component owns layout (THREAD-04).
//
// Face (always visible, D-08):
//   title · angle · whyItFits (grounding line, D-09) · scrollQuote (lead, D-04)
// Expand (tap, D-08):
//   mechanism · seedHook · topic × take × format
// Badge (D-11): needsTake flag
// Secondary chip (D-04): band + fraction + model "sim1-flash"

// ─── Proof receipt (grounding — §11f receipts-on-cards, shared by hook/idea/script/test) ─
// The HookProof schema now lives in `./proof-schema` (a zod leaf) so the Test card — whose
// schema is in the sibling profile-blocks.ts that blocks.ts imports — can reference the proof
// shape without a module cycle. Imported above (used by IdeaCard/CorpusReference/parseProofProp
// below) and re-exported here so every `@/lib/tools/blocks` import site is unchanged. See
// proof-schema.ts for the honesty-spine docs.
export { HookProofSchema };
export type { HookProof };

/**
 * Client-side coercion for a `proof` prop arriving over the SSE content event (§11f).
 * safeParse (not trust-the-wire): a malformed/absent receipt → undefined, so the streaming
 * card renders exactly like an ungrounded one instead of crashing the reveal. Shared by the
 * hooks/ideas/script stream hooks (use-*-stream.ts).
 */
export function parseProofProp(value: unknown): HookProof | undefined {
  if (!value || typeof value !== "object") return undefined;
  const parsed = HookProofSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * `grounded` — did THIS RUN have retrieved sources at all? (2026-07-14)
 *
 * Distinct from `proof`, which answers "did the model attribute THIS CARD to one of them".
 * The two together are what let the renderer tell apart two absences that look identical on
 * the wire but mean opposite things:
 *
 *   grounded: false, no proof → retrieval found nothing (or is off). Nothing to say. Render clean.
 *   grounded: true,  no proof → we HAD real sources and the model still wrote this one from
 *                               scratch. That is a fact about the output, so the card states it
 *                               (<NoSourceNote>) instead of leaving a receipt-shaped hole next to
 *                               a sibling that has one. A half-attributed grid read as broken.
 *
 * OPTIONAL for back-compat: absent on persisted/pre-2026-07-14 blocks → falsy → the old
 * render (silent omission) is preserved exactly. Never infer it from `proof` — a run where
 * NO card attributed a source is still a grounded run, and that is precisely the case the
 * note exists to explain.
 */
export function parseGroundedProp(value: unknown): boolean {
  return value === true;
}

// ─── Card target (per-persona generation) ─────────────────────────────────────
//
// WHO this card was written for, and whether that person then bit. Shared by every skill that
// writes for someone (hooks #299; ideas/script fan-out) — the binding rule is identical, so the
// shape is one type rather than three that drift.
//
// The audience was MEASURED not to steer generation as prompt CONTEXT (handoff §4c: 20 runs,
// embeddings p=0.43, a blind judge told exactly who the audience is scored 45% — chance). The data
// reached the writer and the writer ignored it. So the audience is made explicit in the OUTPUT
// instead: each card is assigned one named reader, and the model must say which.
//
// `verdict`/`quote` are that reader's OWN reaction from the SIM panel — the receipt that the
// aim actually landed. Both nullable: the target archetype may not appear in the run's panel,
// and we never fabricate a reaction (honesty spine — same rule as the band).
//
// `label` is display-only. It NEVER reaches the model (F7); `archetype` is the binding key and
// `repaint` is what the writer is given. Snapshotting the label here is deliberate — it records
// what the persona was CALLED when the card was written, so a later rename cannot silently
// rewrite history (the same reasoning that put `audienceId` on the Read block — never key on a
// user-editable display string).
// NOTE the name: `PersonaTarget` (select-persona-targets.ts) is the SELECTION-side shape — it carries
// the `repaint`, which is prompt input and must never be persisted onto a card or shipped to the
// client. This is the CARD-side shape: display + receipt, no prompt text. Keeping them distinct
// types is what stops the repaint leaking into a block by an innocent-looking spread.
export const CardTargetSchema = z.object({
  archetype: z.string(),                       // binding key — one of the fixed 10. THE NAME IS DERIVED FROM THIS.
  /**
   * The CREATOR'S OWN name for this persona — present ONLY when they set one. Display only; it
   * never reached the model (F7).
   *
   * ⚠️ OPTIONAL ON PURPOSE. When absent the renderer derives the name from `archetype` via
   * `archetypeDisplayName`. The split is deliberate: a creator's name is HISTORY and is snapshotted
   * (a later rename must not rewrite what a card said when it was written), while OUR name for an
   * archetype is just our current vocabulary and is resolved at RENDER — so improving it improves
   * every card ever generated instead of leaving old ones reading "NICHE DEEP BUYER" forever.
   */
  label: z.string().optional(),
  share: z.number(),                           // 0..1 share of the audience
  verdict: z.enum(["stop", "scroll"]).nullable(), // did the person we AIMED at bite?
  quote: z.string().nullable(),                // that person's own words — never invented
});

export type CardTarget = z.infer<typeof CardTargetSchema>;

/**
 * `target` at the wire boundary — safeParse, not trust-the-wire (mirrors parseProofProp).
 *
 * A malformed target → undefined → the card renders with no target line, exactly like an
 * uncalibrated one. The honesty spine again: a card must never name a reader off a payload we
 * could not actually validate.
 */
export function parseTargetProp(value: unknown): CardTarget | undefined {
  if (!value || typeof value !== "object") return undefined;
  const parsed = CardTargetSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

// ─── Population aggregate (Audience Sim v2, Stage 2) ────────────────────────────
// The wire mirror of `PopulationAggregate` (src/lib/audience/population.ts) — the REAL
// O(N) score of ~1,000 individuals sampled off the signature's 10 segments (NOT the 10's
// rollup at higher resolution). Carried on a card so the AudienceLens Population·1,000 Sheet
// renders the genuine distribution the type-to-room path already shows. The interface fields
// are mirrored exactly so `z.infer` is structurally assignable to `PopulationAggregate`.
// OPTIONAL on the block → General / legacy / uncharacterized runs omit it byte-identically.
// Declared before the card schemas because idea/hook/script/remix cards all reference it.
export const PopulationSegmentSchema = z.object({
  archetype: z.string(),   // engine slug — keys the swarm nodes + the legacy breakdown
  displayName: z.string(), // creator label (display_name) falling back to the archetype label
  share: z.number(),       // 0..1 share of the audience
  total: z.number(),       // individuals sampled into this segment
  stop: z.number(),        // how many stopped
  stopPct: z.number(),     // stop / total × 100
});

export const PopulationAggregateSchema = z.object({
  total: z.number(),
  stop: z.number(),
  scroll: z.number(),
  stopPct: z.number(),
  segments: z.array(PopulationSegmentSchema),
  reasons: z.array(z.object({ reason: z.string(), count: z.number() })),
});

export type PopulationAggregateBlock = z.infer<typeof PopulationAggregateSchema>;

/**
 * `population` at the wire boundary — safeParse, not trust-the-wire (mirrors parseTargetProp).
 * A malformed aggregate → undefined → the Sheet falls back to the honest-lean rollup swarm,
 * never a broken distribution (the honesty spine: no fabricated crowd off an unvalidated payload).
 */
export function parsePopulationProp(value: unknown): PopulationAggregateBlock | undefined {
  if (!value || typeof value !== "object") return undefined;
  const parsed = PopulationAggregateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export const IdeaCardBlockSchema = z.object({
  type: z.literal("idea-card"),
  props: z.object({
    // Concept anatomy (D-08)
    title: z.string(),
    angle: z.string(),
    whyItFits: z.string(),          // grounding line from GROUND-03 extractor (D-09)
    mechanism: z.string(),          // named mechanism behind the concept
    seedHook: z.string(),           // the one-line hook the SIM reacted to (D-01)
    needsTake: z.boolean(),         // D-11: shows "needs your first-hand take" badge when true
    topic: z.string(),              // Topic×Take×Format breakdown
    take: z.string(),
    format: z.string().nullable(),  // nullable — not every idea maps to a specific format
    // Embedded Flash signal (D-04/D-10)
    band: z.enum(["Strong", "Mixed", "Weak"]),
    fraction: z.string(),           // e.g. "6/10 stop"
    scrollQuote: z.string(),        // lead per-persona scroll quote (D-04)
    model: z.literal("sim1-flash"), // provenance tag — always Flash for idea cards
    // PROVENANCE (new Qwen call system, 2026-07-22): is the band/fraction a generation-time
    // PROJECTION (the single gen call self-estimated `personaStops` /10 — no SIM panel ran) or a
    // MEASURED room reaction (the persona SIM ran)? Absent ⇒ "measured" (back-compat: every
    // persisted pre-collapse idea card WAS measured by the Flash panel). A "projected" card must
    // never claim measurement — the renderer gates all measured wording on this, and "See the
    // room →" is the door that upgrades a projection to a verdict. Mirrors HookCardBlockSchema.
    provenance: z.enum(["projected", "measured"]).optional(),
    // A4 (premium-thread): true once the `score` event has patched band/fraction. OPTIONAL +
    // back-compat — absent on persisted/pre-A4 blocks → the renderer treats it as already-scored.
    scored: z.boolean().optional(),
    // predictedFailureMode: retained nullable field. Originally the rubric-critic's
    // "if this flops, here's why" texture (Plan 14-02); the critic was removed in S5
    // (was OFF / ~100% fail), so this is always null today. Kept OPTIONAL/nullable so
    // existing persisted blocks + rehydration stay valid (no migration).
    predictedFailureMode: z.string().nullable().optional(),
    // S3′: the card's own 10-persona reaction (generate-rate-rank — keep-all). OPTIONAL so
    // pre-S3′ persisted blocks + rehydration stay valid. The ambient modal reads this (PR-2)
    // instead of re-calling /api/tools/react for a generated card.
    personas: z.array(ReactionPersonaSchema).optional(),
    // GROUNDING (§11f fan-out): the frozen receipt for the real outlier whose proven STRUCTURE
    // this idea adapted. Present ONLY when grounded generation was ON AND the model attributed
    // this idea to a real source (sourceIndex ≥ 1) carrying a handle. OPTIONAL + nullable →
    // ungrounded/unattributed ideas omit it entirely (byte-identical pre-grounding shape).
    proof: HookProofSchema.nullable().optional(),
    // Did the RUN have sources, even if THIS card cited none? See parseGroundedProp. Ideas
    // fan out, so this is the card type where a half-attributed grid was visible.
    grounded: z.boolean().optional(),
    // PER-PERSONA GENERATION (fan-out from hooks #299): the named reader this idea was WRITTEN
    // FOR, and how that exact person then reacted in the SIM. Same contract and the same honesty
    // rule as the hook card — present ONLY on a calibrated run where the model echoed back a
    // target we actually assigned; a writer that ignored its brief loses the LINE rather than
    // getting a generic idea mislabelled with someone's name. OPTIONAL → General and every
    // persisted pre-target card stay byte-identical (regression gate).
    target: CardTargetSchema.optional(),
    // AUDIENCE SIM v2 (Stage 2): the honest N-individual population projection for this idea —
    // a REAL O(N) score of ~1,000 sampled individuals (per-segment stop split), computed by the
    // runner when the active signature carries the v2 axes. Feeds the AudienceLens Population·1,000
    // Sheet. OPTIONAL → General / legacy / uncharacterized runs omit it (byte-identical shape).
    population: PopulationAggregateSchema.optional(),
  }),
});

export type IdeaCardBlock = z.infer<typeof IdeaCardBlockSchema>;

// ─── Hook-card block ──────────────────────────────────────────────────────────
// D-11: schema-validated hook card carrying the hook anatomy + embedded Flash
// band signal. No model-generated UI — the model emits these props only; the
// HookCardRenderer component owns layout (THREAD-04).
//
// Face (always visible, D-11):
//   hookLine · audienceArchetype (D-03) · scrollQuote (lead, D-02/D-04) · rank badge
// Expand (tap, D-08):
//   mechanism · seedHook · channel (optional multi-modal hint)
// Secondary chip (D-04): band + fraction + model "sim1-flash"
// CTA (D-05): "Test full →" affordance with onTest seam (wired in Plan 03)
//
// D-04: NO craft-archetype field (BOLD/GAP/CONTRARIAN/RESEARCH/NARRATIVE/QUESTION).
//   The audienceArchetype field is the AUDIENCE persona tag (D-03), not a craft slug.
//   mechanism is prose reasoning — never a craft slug.
//
// channel: multi-modal hint (spoken/visual/caption/edit/audio) per corpus/hooks.md.
//   nullable — not every hook maps to a specific delivery channel.


export const HookCardBlockSchema = z.object({
  type: z.literal("hook-card"),
  props: z.object({
    // Hook anatomy (D-11)
    hookLine: z.string(),              // the verbatim/executable hook text
    audienceArchetype: z.string(),     // D-03 tag from deriveAudienceArchetype (audience persona, NOT craft)
    mechanism: z.string(),             // named attention mechanism — prose, NEVER a craft slug (D-04)
    // MAVEN'S PICK (spec 2026-11-25-maven-pick-design.md §2): the writer's one plain sentence on why a
    // viewer stops on this hook, for the creator (the new look's line under the pack and the hook's
    // sheet). `mechanism` stays the writer's own reasoning. OPTIONAL and unbounded: a pack written
    // before this has none, and a long or odd one never costs a card (the screen decides what it shows).
    why: z.string().optional(),
    seedHook: z.string(),              // the one-line hook the SIM reacted to (may equal hookLine)
    rank: z.number().int().positive(), // #1..N rank position (D-01)
    // Embedded Flash signal (D-02/D-04/D-10)
    band: z.enum(["Strong", "Mixed", "Weak"]),
    fraction: z.string(),              // e.g. "6/10 stop"
    scrollQuote: z.string(),           // lead per-persona scroll quote (D-02/D-04 texture)
    model: z.literal("sim1-flash"),    // provenance tag — always Flash for hook cards
    // PROVENANCE (new Qwen call system, 2026-07-22): is the band/fraction a generation-time
    // PROJECTION (the single gen call self-estimated `personaStops` /10 — no SIM panel ran) or a
    // MEASURED room reaction (the persona SIM ran)? Absent ⇒ "measured" (back-compat: every
    // persisted pre-collapse hook card WAS measured by the Flash panel). A "projected" card must
    // never claim measurement — the renderer gates all "the room reacted / SIM-1 Flash / N reactors"
    // language on this, and "See the room →" is the door that upgrades a projection to a verdict.
    provenance: z.enum(["projected", "measured"]).optional(),
    // A4 (premium-thread): true once the `score` event has patched band/fraction. OPTIONAL +
    // back-compat — absent on persisted/pre-A4 blocks → the renderer treats it as already-scored.
    scored: z.boolean().optional(),
    // Multi-modal hint (corpus/hooks.md) — nullable
    channel: z.string().nullable(),    // e.g. "spoken", "visual", "caption", "edit", "audio"
    // VISUAL HOOK (owner 2026-07-22): the FIRST-FRAME technique that opens the video, paired
    // beside the spoken hookLine — the *execution* of the ranked hook, not a competing hook. The
    // technique name is a real Sandcastles first-frame TECHNIQUE (corpus.ts: 'crash-zoom',
    // 'match-cut', 'on-screen-text', …), `onScreen` is what is literally on screen at 0s.
    // OPTIONAL + nullable → hooks without a visual angle omit it entirely (byte-identical to the
    // pre-visualHook shape → regression gate). Inert in prod until the runner emits it (deferred).
    visualHook: z
      .object({
        technique: z.string(), // named first-frame technique (grounded taxonomy)
        onScreen: z.string(),  // what is literally on screen at 0s
      })
      .nullable()
      .optional(),
    // predictedFailureMode: retained nullable field. Originally the rubric-critic's
    // "if this flops, here's why" texture (Plan 14-02); the critic was removed in S5
    // (was OFF / ~100% fail), so this is always null today. Kept OPTIONAL/nullable so
    // existing persisted blocks + rehydration stay valid (no migration).
    predictedFailureMode: z.string().nullable().optional(),
    // S3′: the card's own 10-persona reaction (generate-rate-rank — keep-all). OPTIONAL so
    // pre-S3′ persisted blocks + rehydration stay valid. The ambient modal reads this (PR-2)
    // instead of re-calling /api/tools/react for a generated card.
    personas: z.array(ReactionPersonaSchema).optional(),
    // GROUNDING (§11f receipts-on-cards): the frozen receipt for the real outlier whose
    // proven STRUCTURE this hook adapted. Present ONLY when grounded generation was ON AND
    // the model attributed this hook to a real source (sourceIndex ≥ 1) carrying a handle.
    // OPTIONAL + nullable → ungrounded/unattributed hooks omit it entirely (byte-identical
    // to the pre-grounding shape → regression gate) and the honesty spine holds: no receipt
    // without a real, above-baseline source.
    proof: HookProofSchema.nullable().optional(),
    // Did the RUN have sources, even if THIS card cited none? See parseGroundedProp. Hooks
    // fan out like ideas, so the same half-attributed grid is reachable here.
    grounded: z.boolean().optional(),
    // PER-PERSONA GENERATION: the named reader this hook was WRITTEN FOR, and how that exact
    // person then reacted to it in the SIM. Present ONLY on a calibrated run where the model
    // echoed back a target we actually assigned (see hooks-runner) — a run whose writer ignored
    // the assignment loses the line rather than mislabelling the hook. OPTIONAL → General and
    // every persisted pre-target card stay byte-identical (regression gate).
    target: CardTargetSchema.optional(),
    // AUDIENCE SIM v2 (Stage 2): the honest N-individual population projection for this hook —
    // a REAL O(N) score of ~1,000 sampled individuals (per-segment stop split), computed by the
    // runner when the active signature carries the v2 axes. Feeds the AudienceLens Population·1,000
    // Sheet. OPTIONAL → General / legacy / uncharacterized runs omit it (byte-identical shape).
    population: PopulationAggregateSchema.optional(),
  }),
});

export type HookCardBlock = z.infer<typeof HookCardBlockSchema>;

// ─── Script-card block ────────────────────────────────────────────────────────
// D-02 card anatomy — beat structure (Hook→Setup→Turn→Payoff→CTA) with per-beat
// timing and retentionMarker (craft reasoning — not a score).
//
// Honesty spine (Pitfall 5 — OPENER ONLY):
//   band/fraction describe the OPENER beat only — NOT the full-watch retention
//   or a global quality score. The openingBeatSeed is the line fed to the Flash
//   hook-beat gate (D-01). Per-beat retentionMarker is craft reasoning explaining
//   WHY that beat holds attention — it is prose, never a numeric score.
//
// Fixed typed renderer — model emits validated props only; ScriptCardRenderer owns
// ALL layout (THREAD-04). ONE script per run (D-02). model literal forces sim1-flash
// provenance (D-10).

export const ScriptCardBlockSchema = z.object({
  type: z.literal("script-card"),
  props: z.object({
    // Beat structure (Hook → Setup → Turn → Payoff → CTA per D-02)
    beats: z.array(
      z.object({
        label: z.string(),             // beat name (e.g. "Hook", "Setup", "Turn", "Payoff", "CTA")
        content: z.string(),           // the actual script content for this beat
        timing: z.string(),            // timing window (e.g. "0–3s", "3–15s")
        retentionMarker: z.string(),   // craft reasoning: WHY this beat holds attention — NOT a score
        // FILMING (owner 2026-07-22): the per-beat director cue — HOW to shoot this beat
        // (camera/framing · b-roll or on-screen text · delivery), distinct from `content` (what
        // to say) and `retentionMarker` (why it holds). Visible under the beat's content. OPTIONAL
        // + nullable → beats without direction omit it (back-compat; inert in prod until wired).
        filming: z.string().nullable().optional(),
      }),
    ),
    openingBeatSeed: z.string(),       // the one-line hook fed to the Flash hook-beat gate (D-01)
    // TOPIC / FORMAT (owner 2026-07-22): a script realizes a topic in a format — the meta line
    // ("Talking-head · Creator growth"). OPTIONAL + nullable → omitted when unknown (back-compat).
    topic: z.string().nullable().optional(),
    format: z.string().nullable().optional(),
    // PRODUCTION (owner 2026-07-22): the consolidated "How to film" summary at the foot of the
    // card — the shot list, key on-screen text, and setup, complementing the per-beat cues. Owner
    // chose BOTH per-beat cues AND this summary. OPTIONAL + nullable → omitted when absent.
    production: z
      .object({
        shots: z.string(),                        // shot list summary
        onScreenText: z.string(),                 // key on-screen text overlays
        setup: z.string(),                        // gear / lighting / framing setup
        edit: z.string().nullable().optional(),   // edit style (optional)
      })
      .nullable()
      .optional(),
    // Opener-scoped band signal (Pitfall 5 — OPENER ONLY, not full-watch/general retention)
    band: z.enum(["Strong", "Mixed", "Weak"]),
    fraction: z.string(),              // e.g. "7/10 stop" — opener audience fraction only
    scrollQuote: z.string(),           // lead per-persona scroll quote for the opener (D-04)
    model: z.literal("sim1-flash"),    // provenance tag — always Flash for script cards (D-10)
    // PROVENANCE (new Qwen call system, 2026-07-22): the opener band/fraction is a generation-time
    // PROJECTION (the single gen call self-estimated the opener's `personaStops` /10 — no opener SIM
    // ran) vs a MEASURED opener reaction. Absent ⇒ "measured" (back-compat). A "projected" card must
    // never claim measurement — opener-scoped honesty (Pitfall 5) still holds either way. Mirrors
    // HookCardBlockSchema; "See the room →" fires the real opener reaction.
    provenance: z.enum(["projected", "measured"]).optional(),
    // S3′: the opener's 10-persona reaction. OPTIONAL (back-compat). Ambient modal reads it (PR-2).
    personas: z.array(ReactionPersonaSchema).optional(),
    // GROUNDING (§11f fan-out): the frozen receipt for the real outlier whose proven STRUCTURE
    // this script adapted (one script → at most one receipt). Present ONLY when grounded
    // generation was ON AND the model attributed the script to a real source (sourceIndex ≥ 1)
    // carrying a handle. OPTIONAL + nullable → ungrounded scripts omit it (byte-identical shape).
    proof: HookProofSchema.nullable().optional(),
    // Did the RUN have sources, even if the script cited none? See parseGroundedProp. A script
    // has no sibling to look half-rendered against (one per run), but the statement is the same
    // fact and the receipt primitive is shared — so it says it too, rather than drifting.
    grounded: z.boolean().optional(),
    // PER-PERSONA GENERATION (fan-out from hooks #299): the named reader this script was WRITTEN
    // FOR — normally inherited from the hook the creator picked, so the script develops that hook
    // for the same person. `verdict`/`quote` are that person's reaction to the OPENER only (D-01),
    // which is the only thing the SIM ever scores — the card must never read as a full-watch
    // promise. OPTIONAL → General and every persisted pre-target card stay byte-identical.
    target: CardTargetSchema.optional(),
    // AUDIENCE SIM v2 (Stage 2): the honest N-individual population projection for this script's
    // OPENER (scored opener-as-hook, D-01), computed by the runner when the active signature
    // carries the v2 axes. Feeds the AudienceLens Population·1,000 Sheet. OPTIONAL → General /
    // legacy / uncharacterized runs omit it (byte-identical shape).
    population: PopulationAggregateSchema.optional(),
  }),
});

export type ScriptCardBlock = z.infer<typeof ScriptCardBlockSchema>;

// ─── Remix-card block ─────────────────────────────────────────────────────────
// Maps the decode→adapt anatomy into a typed thread card.
//
// Honesty spine (Pitfall 5 — OPENER ONLY):
//   band/fraction describe the ADAPTED HOOK scroll-stop only — NOT full-video
//   retention or a global quality score of the original video.
//
// sourceDecode carries the REAL structural decode output (D-05, the moat):
//   hookPattern / structure / theTurn / emotionalBeat are the four fixed beats
//   from the Decode engine (decode-types.ts BeatId order: hook_pattern,
//   structure_pacing, the_turn, emotional_beat). These are surfaced in the
//   card's expand section so the creator understands WHY the original worked.
//
// Fixed typed renderer — model emits validated props only; RemixCardRenderer owns
// ALL layout (THREAD-04). model literal forces sim1-flash provenance (D-10).

export const RemixCardBlockSchema = z.object({
  type: z.literal("remix-card"),
  props: z.object({
    // Adapt output — the niche-adapted concept anatomy (AdaptConcept UI mapping D-09)
    adaptedHook: z.string().min(1),    // bold adapted headline (AdaptConcept.hook)
    angle: z.string().min(1),          // structural angle borrowed (muted sub-row)
    whoItsFor: z.string().min(1),      // target audience in niche (muted sub-row)
    formatBorrowed: z.string().min(1), // format pattern chip — prefixed "Borrowed:" in UI

    /**
     * The remix_blueprints row this card's beat-by-beat script lives in (phase 1, 2026-08-10).
     * OPTIONAL and additive: every card persisted before this lane has none and renders exactly
     * as it did. The script is NOT inlined here on purpose — phase 5's revise_remix rewrites the
     * row, and a copy frozen inside a thread message would drift from it silently.
     *
     * nanoid(12) shape, matching analysis ids — never a uuid.
     */
    blueprintId: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/u).optional(),
    /**
     * WHICH entry of that row's `script[]` is this card's own version.
     *
     * One blueprint row serves all of a run's ranked cards — one source video, one skeleton, N
     * adapted scripts — so the id alone does not identify a script. Without this, every card in
     * a run renders the rank-1 card's shoot sheet, which reads as a plausible sheet rather than
     * as a bug. Absent ⇒ 0, which is correct for the single-card case and for every pre-lane
     * block (they have no blueprintId either, so nothing reads it).
     */
    blueprintVariant: z.number().int().min(0).optional(),

    // Source video cover thumbnail (resolveVideoUrl → resolveAndRehost surfaces it) — an
    // ephemeral CDN image, display-only. OPTIONAL/additive (back-compat): absent → the card
    // renders with no source thumbnail. SUPERSEDED for display by `proof` below, which carries
    // the same cover plus the attribution; kept for back-compat with already-stored blocks.
    coverUrl: z.string().optional(),

    /**
     * The source post, attributed (2026-07-13). Remix is the most source-derived skill we
     * ship — it adapts ONE specific real video — yet it used to render that video as an
     * anonymous thumbnail: no creator, no reach, no way back to the original. It now carries
     * the same receipt shape as the grounded cards.
     *
     * Honest by construction: only `handle`, `views`, `coverUrl` and `videoUrl` are ever
     * populated here. `multiplier`/`baselineLabel` stay null (a remix source has no follower
     * baseline, so it has no measured outlier basis) and `fitLabel` stays null (you chose this
     * video; nothing scored it against your audience). The receipt renders exactly the facts
     * we hold. Absent when the actor gave us no author to name.
     */
    proof: HookProofSchema.nullable().optional(),

    // Source decode anatomy — the REAL structural decode (D-05 moat, NOT a metadata guess)
    // Shown on expand: WHY the original video worked structurally
    // OPTIONAL (v8 Phase 2): a drop-seeded remix card adapts a pre-torn CORPUS row that
    // never ran the decode engine — it omits sourceDecode rather than fabricating beats
    // (honesty spine). Every runner-produced card still carries the real 4-beat decode.
    sourceDecode: z
      .object({
        hookPattern: z.string().min(1),  // hook_pattern beat body
        structure: z.string().min(1),    // structure_pacing beat body
        theTurn: z.string().min(1),      // the_turn beat body
        emotionalBeat: z.string().min(1),// emotional_beat beat body
        // "Why the original worked" in plain words (decode-prompts.ts WHY_PLAIN_RULE). Absent on
        // remixes stored before it existed: the sheet falls back to the beats above.
        whyPlain: z.string().min(1).optional(),
      })
      .optional(),

    // Opener-scoped band signal (Pitfall 5 — adapted hook scroll-stop ONLY)
    band: z.enum(["Strong", "Mixed", "Weak"]),
    fraction: z.string().min(1),       // e.g. "7/10 stop" — adapted hook audience fraction only
    // Lead per-persona scroll quote for the adapted hook. "" is LEGAL (matches the other card
    // schemas): AdaptConcept.stopQuote is optional BY DESIGN (adapt.ts — a partial model response
    // still validates so the 3-concept contract holds), and a min(1) here silently deleted any
    // quote-less concept downstream (drop-seed + the runner's D-14 gate), breaking that contract
    // one layer up. Empty renders quote-less — the state flat-card-reactions already models.
    scrollQuote: z.string(),
    model: z.literal("sim1-flash"),    // provenance tag — always Flash for remix cards (D-10)
    // PROVENANCE (new Qwen call system, 2026-07-22): the adapted-hook band/fraction is a generation-
    // time PROJECTION (the single adapt call self-estimated each concept's `personaStops` /10 — no
    // persona SIM ran) vs a MEASURED reaction. Absent ⇒ "measured" (back-compat). A "projected" card
    // must never claim measurement — the adapted-hook opener scope (Pitfall 5) still holds. Mirrors
    // HookCardBlockSchema; "See the room →" fires the real reaction.
    provenance: z.enum(["projected", "measured"]).optional(),

    // 08-04 / D-03 STEER tag: the active calibrated audience this remix was generated for.
    // Absent/empty = General (no steer) → renderer shows NO tag (regression-safe no-op).
    // Populated only when a non-general audience is active (remix-runner Task 1).
    audienceName: z.string().min(1).optional(),
    // S3′: the adapted hook's 10-persona reaction. OPTIONAL (back-compat). Modal reads it (PR-2).
    personas: z.array(ReactionPersonaSchema).optional(),
    // AUDIENCE SIM v2 (Stage 2): the honest N-individual population projection for the adapted
    // hook (opener-scoped, Pitfall 5), computed by the runner when the active signature carries
    // the v2 axes. Feeds the AudienceLens Population·1,000 Sheet. OPTIONAL → General / legacy /
    // uncharacterized runs omit it (byte-identical shape).
    population: PopulationAggregateSchema.optional(),
    // READY TO FILM (owner 2026-07-22): the shoot plan for YOUR adapted version — how to execute
    // the borrowed format for your angle. Mirrors the Script card's `production`. This is the
    // remix's "decode → adapt → FILM" payoff: `sourceDecode`/`formatBorrowed` describe the
    // ORIGINAL; this describes what YOU shoot. OPTIONAL + nullable → back-compat; inert in prod
    // until the runner emits it (deferred, same as the script card's production).
    production: z
      .object({
        shots: z.string(),                        // shot list for the adapted version
        onScreenText: z.string(),                 // key on-screen text overlays
        setup: z.string(),                        // gear / lighting / framing setup
        edit: z.string().nullable().optional(),   // edit style (optional)
      })
      .nullable()
      .optional(),
  }),
});

export type RemixCardBlock = z.infer<typeof RemixCardBlockSchema>;

// ─── Outlier-grid block (Discover) ──────────────────────────────────────────────
// Phase 08 (D-13/D-14). A Discover outlier TILE: the VideoCard metrics grid + a
// MEASURED outlier multiplier carrying its honest baseline label + a source tag.
//
// Honesty spine (Pitfall 5 / D-05 / D-11):
//   This block carries NO band, NO 0-100 score, and NO `model: sim1-flash` field.
//   Discover tiles are MEASURED scrape data (real engagement arithmetic), NOT SIM
//   output. The multiplier is the per-author receipt from outlier-receipt.ts — NOT
//   `rankOutliers`' within-set median, which moves with the size of the pull and is
//   a selection signal only. The renderer MUST surface the multiplier WITH its
//   baselineLabel — NEVER a bare "{n}×" (D-05) — and must render NEITHER when the
//   row has no honest denominator.
//
// The video reference (videoUrl / platformVideoId / caption) is what the
// "Remix → Read" CTA needs to launch the discover→remix chain (chain-handoff.ts).
// Fixed typed renderer — model/route emits validated props only; OutlierTile owns
// ALL layout (THREAD-04).

export const OutlierGridBlockSchema = z.object({
  type: z.literal("outlier-grid"),
  props: z.object({
    tiles: z.array(
      z.object({
        // Video reference — what Remix needs (videoUrl is the rehost anchor)
        platformVideoId: z.string().min(1),
        videoUrl: z.string().min(1),
        caption: z.string(),
        // Cover thumbnail (clockworks videoMeta.coverUrl) — ephemeral CDN image, display-only.
        // OPTIONAL/additive: existing persisted outlier-grid blocks stay valid; absent → the
        // tile renders exactly as before (no cover banner).
        coverUrl: z.string().optional(),
        // VideoCard-derived metrics grid (measured scrape data)
        views: z.number(),
        likes: z.number(),
        comments: z.number(),
        shares: z.number(),
        saves: z.number(),
        durationSeconds: z.number(),
        postedAt: z.string(),                          // ISO string (block props are JSON-serializable)
        // Measured outlier signal (NOT a SIM score — Pitfall 5).
        //
        // The PER-AUTHOR receipt (outlier-receipt.ts), not the within-set median that ranks the
        // pull: "vs their usual views" on a profile pull, "vs followers" on a niche one. Both
        // fields are NULLABLE together — a row with no author aggregates gets no badge rather
        // than an invented number, and D-05 still holds (never a bare "{n}×").
        //
        // `.nullish()` rather than a narrower type on purpose: persisted blocks written before
        // 2026-08-11 carry the old "vs own"/"vs niche" labels and must stay valid to parse.
        multiplier: z.number().nullish(),
        baselineLabel: z.string().min(1).nullish(),
        // Source tag (D-15): "Your channel" | "Competitor" (profile) | niche label (niche)
        source: z.string().min(1),
        // ── Phase 11 Explore extension (EXPLORE-03/05) ──────────────────────────
        // The audience-relative fit ESTIMATE (EXPLORE-03 / D-01). Level WORD only —
        // NO number, NO band, NO quote, NO model tag (D-02 honesty: re-ranked math
        // from rankWithAudienceFit, NOT SIM output). `null` = no calibrated audience
        // signal → renderer omits the bar entirely (degrade, D-02). OPTIONAL →
        // existing persisted outlier-grid blocks stay valid (no migration, mirrors
        // predictedFailureMode).
        fit: z.object({ level: z.enum(["Strong", "Fair", "Weak"]) }).nullable().optional(),
        // Whether this tile offers the "+ Track account" affordance (EXPLORE-05 / D-08).
        // OPTIONAL → existing Discover-view blocks default to no track button.
        trackable: z.boolean().optional(),
        // The @handle the track button writes (no '@', lowercased), present only when
        // trackable. Profile-mode pulls only — niche-mode video items carry no author
        // handle (RESEARCH Q3).
        trackHandle: z.string().optional(),
      }),
    ),
    mode: z.enum(["profile", "niche"]),
    // NOTE: deliberately NO `model: "sim1-flash"`, NO `band`, NO `score` for the
    //       MEASURED tile — Discover tiles are measured data, not SIM output
    //       (Pitfall 5 / D-11). The Phase 11 `fit` field above is an explicit
    //       audience-fit ESTIMATE (re-ranked math), not a SIM verdict.
  }),
});

export type OutlierGridBlock = z.infer<typeof OutlierGridBlockSchema>;

// ─── Multi-audience-read block (the Read — Phase 08, W3/W4) ──────────────────────
// Plan 08-05 (READ-01): the single-audience concept Read landing — the moat payoff.
// Plan 08-06 (D-09): extends the SAME block to the 2-audience compare + verbatim wall.
//
// Honesty spine (Pitfall 5 / D-11): each audience entry carries a qualitative
//   band (Strong/Mixed/Weak) + audience fraction string ONLY — NEVER a numeric
//   0-100 score. The `.strict()` on each entry REJECTS any payload that smuggles a
//   `score` (or any other unknown) field, enforcing the bands-only contract at the
//   validation boundary. Provenance is `model: z.literal("sim1-flash")` (D-10),
//   mirroring BandBlockSchema.
//
// Array shape (D-09): `audiences` is an array — this plan emits exactly 1 entry;
//   Plan 08-06 emits up to 2 (active calibrated audience vs General). The array is
//   W4-ready so the 2-audience compare is additive, not a schema change.
//
// Per audience: name + aggregate band + fraction (from aggregateFlash — do NOT
//   re-roll), the one-line interpretation, the Lever line, the who-not-for segment
//   (from deriveWhoNotFor — D-10), and the per-persona drill (archetype + verdict +
//   quote, the exact PersonasBlock shape reused in the renderer).

export const MultiAudienceReadBlockSchema = z.object({
  type: z.literal("multi-audience-read"),
  props: z.object({
    audiences: z
      .array(
        z
          .object({
            name: z.string().min(1),                      // audience display name
            // ROLLUP-01 — the ATTRIBUTION key. `name` is a user-editable display string, so
            // rolling a persisted Read up to /audience/[id] by name would re-attribute (or
            // silently drop) every Read the moment an audience is renamed — and would attach
            // one audience's history to a DIFFERENT audience later recreated under the same
            // name. The id is the only stable handle. "general" is the GENERAL_AUDIENCE
            // sentinel (audience-repo.ts:40), so the General side of a compare is attributable
            // too. OPTIONAL because it is purely additive: the 7 blocks already persisted omit
            // it, and `.strict()` re-validates on EVERY rehydration (loadMessages) — a required
            // field here would turn every one of them into an `__unsupported__` placeholder in
            // the thread UI. Un-attributed legacy blocks are EXCLUDED from the rollup, never
            // guessed at by name.
            audienceId: z.string().min(1).optional(),
            band: z.enum(["Strong", "Mixed", "Weak"]),    // aggregate band — NO score (Pitfall 5)
            fraction: z.string().min(1),                  // e.g. "8/10 stop"
            interpretation: z.string().min(1),            // the one-line Read interpretation
            lever: z.string().min(1),                     // the "Lever →" line — the one thing to act on
            whoNotFor: z.string(),                        // "Scrolls past" segment (may be "" → no line)
            personas: z.array(
              z.object({
                archetype: z.string(),
                verdict: z.enum(["stop", "scroll"]),
                quote: z.string().min(1).max(160),
              }),
            ),
          })
          .strict(), // forbids `score` or any 0-100 numeric field (bands-only honesty spine)
      )
      .min(1),
    model: z.literal("sim1-flash"),                       // provenance — always Flash (D-10)
    // TRUST-01 run-level honesty badge (P3 03-07). Presentation-only, derived UPSTREAM
    // from the ACTIVE audience's `resolveTier(...)` — it carries NO score and is purely
    // additive (older persisted payloads omit it → renderer falls back to "Directional",
    // never silently "Validated"). TOP-LEVEL on `props`, NOT inside the per-audience
    // `.strict()` entry: that entry forbids unknown keys (would reject this), and the
    // tier is RUN-level, not per-audience. Does NOT touch the bands-only honesty spine.
    tier: z.enum(["Validated", "Directional"]).optional(),
    // ROLLUP-01 — WHAT was read. The Read route persists ONLY this assistant block; unlike
    // /api/tools/chat it never writes a user turn, so before this field the concept text
    // survived NOWHERE — not in the block, not in the thread. A divergence panel reports
    // "the two verdicts per concept", which is unreadable without the concept.
    //
    // RUN-level (one concept per Read), so it sits beside `model`/`tier` and NOT inside the
    // `.strict()` per-audience entry, which forbids unknown keys. Capped at the route's own
    // MAX_CONCEPT_LENGTH so a payload the route accepts can never fail its own write
    // boundary. Optional + additive: the already-persisted blocks omit it.
    concept: z.string().min(1).max(2000).optional(),
    // P3 orphaned-pin honesty: the thread's pinned audience no longer resolved (deleted /
    // disconnected), so this Read scored General instead — and says so. The route sets it;
    // the renderer maps it to one quiet line ("Audience removed · scoring against General.").
    // A typed literal, not free text: the fact lives here, the copy lives in the renderer.
    // RUN-level + optional + additive: persisted blocks omit it, and a transient load error
    // NEVER sets it (that would claim "removed" about an audience that still exists).
    fallback: z.literal("audience-removed").optional(),
  }),
});

export type MultiAudienceReadBlock = z.infer<typeof MultiAudienceReadBlockSchema>;

// ─── Persona-chat-turn block (P9 / LIVE-03, D-03) ────────────────────────────────
// The "Ask them why →" chat-with-persona sub-thread (Plan 09-03). One turn per row.
//
// NO MIGRATION REQUIRED: these persist as ordinary `messages` rows (body = typed-block
// JSONB array) in the EXISTING grounded thread (threads.reading_id). The "sub-thread" is
// simply the subset of a thread's messages whose blocks are `persona-chat-turn` for a given
// `archetype` — re-validated through loadMessages on rehydration (D-14). The Read is ALREADY
// a thread; `messages` carries any registered block, so no parent_message_id column is added.
//
// Honesty spine: a persona-chat turn is labeled SIM-1 in-voice text — it carries NO band,
// NO score, NO fabricated crowd. `archetype` is the persona tag; `role` distinguishes the
// creator's question from the persona's in-voice answer.

export const PersonaChatTurnBlockSchema = z.object({
  type: z.literal("persona-chat-turn"),
  props: z.object({
    archetype: z.string().min(1),         // the persona this sub-thread belongs to (D-03)
    role: z.enum(["user", "assistant"]),  // creator question vs persona in-voice answer
    text: z.string().min(1),              // the turn content
  }),
});

export type PersonaChatTurnBlock = z.infer<typeof PersonaChatTurnBlockSchema>;

// ─── Account-read block (the Account Read — Phase 10, SELF-01/02/03) ─────────────
// Plan 10-05: "A Read on your own account" — the know-thyself companion to Discover's
// know-thy-competitor. A STATIC composed card (multi-audience-read is the precedent)
// that maps the deterministic AccountReadResult (account-read.ts) onto the fixed
// `reading/` renderers (ReadingHero + ReadingSection accordions). NO model-generated UI.
//
// Honesty spine (SELF-02, carries P7 D-06): the `fallback:'thin'` discriminant carries
// NO patterns — the renderer shows the warning-toned "Not enough history to read yet"
// state, NEVER a fabricated pattern. A non-fallback payload always carries `patterns`.
//
// Accuracy track record (SELF-03): `trackRecord` is { withinPct, lastN } | null. Null →
// the renderer shows the "not enough posted outcomes yet" empty copy. The number is data
// (cream-primary), never a coral CTA.
//
// The block is SAVABLE to the shelf as item_type 'read' (SaveAffordance, Plan 04). Its
// own props ARE the snapshot the shelf re-renders without a re-fetch.

const FormatMixEntrySchema = z.object({
  label: z.string(),
  count: z.number(),
  pct: z.number(),
});

const AccountReadPatternsSchema = z.object({
  recurringHooks: z.array(z.string()),
  formatMix: z.array(FormatMixEntrySchema),
  dropPoints: z.array(z.string()),
  working: z.array(z.string()),
  fix: z.array(z.string()),
});

const TrackRecordSchema = z.object({
  withinPct: z.number(),
  lastN: z.number(),
});

// Real scraped profile header (Tier C scrape-data slice) — avatar / display name /
// verified / counts. avatarUrl is a plain string (may be "" or an ephemeral CDN URL),
// not z.url(), so an empty/expired avatar never fails validation.
const AccountReadProfileSchema = z.object({
  handle: z.string(),
  displayName: z.string(),
  avatarUrl: z.string(),
  verified: z.boolean(),
  followerCount: z.number(),
  videoCount: z.number(),
});

// One analyzed post as a cover thumbnail (real scrape media). coverUrl is an ephemeral
// TikTok-CDN image (display-only) — plain string, optional; the renderer degrades to a
// placeholder tile when it's absent or has expired in a saved snapshot.
const AnalyzedVideoSchema = z.object({
  coverUrl: z.string().optional(),
  views: z.number(),
  caption: z.string(),
  videoUrl: z.string(),
});

export const AccountReadBlockSchema = z.object({
  type: z.literal("account-read"),
  props: z.object({
    // The creator's own handle (resolved from session — T-10-12, never arbitrary input).
    handle: z.string().min(1),
    // Honest thin-history flag (SELF-02). When true, patterns are omitted and the
    // renderer shows the warning-toned fallback. When absent/false, `patterns` is present.
    fallback: z.literal("thin").optional(),
    // Real scrape header — present on the success path, absent on the thin fallback.
    profile: AccountReadProfileSchema.optional(),
    // The analyzed posts as cover thumbnails (real scrape media) — present on success.
    analyzedVideos: z.array(AnalyzedVideoSchema).optional(),
    // Pattern payload — present on the success path, absent on the thin fallback.
    patterns: AccountReadPatternsSchema.optional(),
    // Accuracy track record (SELF-03) — null below the row threshold (empty copy shown).
    trackRecord: TrackRecordSchema.nullable().optional(),
  }),
});

export type AccountReadBlock = z.infer<typeof AccountReadBlockSchema>;

// ─── input-request ──────────────────────────────────────────────────────────────
// An in-thread input affordance the chat AGENT surfaces when a skill needs structured input the
// creator's sentence didn't supply — a video LINK to remix, a concept to read, a niche to explore —
// or nothing at all (an account read resolves your own handle server-side). Instead of hallucinating
// a value or answering in prose, the agent calls request_input({ action }) and the loop emits ONE of
// these; the renderer shows the right inline field (or a confirm button for `none`), and on submit the
// client runs the named `action` skill on ITS OWN dedicated route so its card lands in the SAME thread.
//
// NO model-generated UI: the model only CHOOSES which action to request (+ an optional prefill value
// for text fields); kind/label/placeholder are set by the loop from SKILL_CAPABILITIES, never by the
// model. The `kind`/`action` enums widened from the original link/remix literals (2026-07-18) —
// already-persisted `{kind:"link", action:"remix"}` blocks still validate byte-identically.
export const InputRequestBlockSchema = z.object({
  type: z.literal("input-request"),
  props: z.object({
    // The input shape: a single URL field, a free-text field, none (a confirm-to-run button),
    // or an upload (a video file drop, with a URL alternative — the heaviest input, /test).
    kind: z.enum(["link", "text", "none", "upload"]),
    // The skill the submitted value (or button tap) runs, in-thread on its own route.
    //
    // DERIVED from SKILL_CAPABILITIES, not restated. skill-capabilities.ts has always documented
    // this enum as deriving from its keys ("so they can't drift") — it did not, it was a hand-kept
    // copy, and adding a capability there left blocks that the write boundary rejected. The import
    // is safe: skill-capabilities.ts is pure data with no imports and no React.
    action: z.enum(SKILL_INPUT_ACTIONS as [string, ...string[]]),
    // Field label / confirm-card prompt + placeholder (deterministic copy, set by the loop — never model text).
    label: z.string().min(1),
    placeholder: z.string().optional(),
    // OPTIONAL prefill — a value the creator ALREADY gave (a niche, a concept, or the video link they
    // pasted) that the model extracted, so they review-and-tap instead of typing it twice. Editable +
    // still requires a submit tap (never auto-spends). The loop shape-checks it against the action's
    // declared SKILL_CAPABILITIES.prefill and drops a mismatch, so a `link`/`upload` prefill is always
    // a real URL. Absent on `none` fields and every pre-2026-07-18 block.
    prefill: z.string().optional(),
    // Platform the action runs on (carried from the turn so the skill targets the right feed).
    platform: z.enum(["tiktok", "instagram", "youtube"]).optional(),
  }),
});

export type InputRequestBlock = z.infer<typeof InputRequestBlockSchema>;

// ─── ask-user ──────────────────────────────────────────────────────────────────
// The ask-back panel (spec 2026-12-10-router-askback-tools §4). `origin: "model"`: the chat model called ask_user;
// its `toolCallId` lets the next turn replay the call and the creator's answer as the tool result. `origin: "router"`:
// the router's own panel (decide.ts); `intents` hold what each option does and `other` what typed text means. Both are
// read back from the stored block by the server, never from a request body. Answered = a later user row whose
// markdown carries `answer.askId` (ask-user.ts findOpenAsk). The client imports only the types below; the builders
// and the answer's resolution live in ask-user.ts, which is server-only.
const AskOptionSchema = z.object({ label: z.string().min(1).max(40), description: z.string().max(200) });
const AskQuestionSchema = z.object({
  question: z.string().min(2).max(200),
  header: z.string().min(1).max(12),
  options: z.array(AskOptionSchema).min(2).max(4),
  multi: z.boolean(),
});
/** Caps on a router option's stored intent; `routerPanelBlock` (ask-user.ts) fits an intent to them. */
export const ASK_INTENT_TEXT_CAP = 2000;
export const ASK_INTENT_ANCHOR_CAP = 5000;
const RouterIntentSchema = z.union([
  z.object({
    kind: z.literal("run"),
    skill: z.enum(["ideas", "hooks", "script"]),
    topic: z.string().max(ASK_INTENT_TEXT_CAP),
    anchor: z.string().max(ASK_INTENT_ANCHOR_CAP).optional(),
    count: z.number().int().min(1).max(20).optional(),
    cards: z.array(z.string().max(CARD_LINE_CAP)).max(MAX_CARDS).optional(),
  }),
  z.object({ kind: z.literal("chat"), ask: z.string().max(ASK_INTENT_TEXT_CAP) }),
]);
export const AskUserBlockSchema = z.object({
  type: z.literal("ask-user"),
  props: z.object({
    askId: z.string().uuid(),
    origin: z.enum(["model", "router"]),
    questions: z.array(AskQuestionSchema).min(1).max(3),
    toolCallId: z.string().max(200).optional(),
    intents: z.array(RouterIntentSchema).max(4).optional(),
    other: z
      .union([
        z.object({ kind: z.literal("topic"), skill: z.enum(["ideas", "hooks", "script"]) }),
        z.object({ kind: z.literal("route") }),
      ])
      .optional(),
  }),
});
export type AskUserBlock = z.infer<typeof AskUserBlockSchema>;
/** One pick in a panel answer: `{ q, options, other? }` (the shape the markdown `answer` stores). */
export type AskPickProps = z.infer<typeof AskPickSchema>;
/** A panel answer as a user row stores it and the client sends it: `{ askId, picks }`. */
export type AskAnswerProps = NonNullable<MarkdownBlock["props"]["answer"]>;

// ─── Corpus references (the chat agent's cited sources) ──────────────────────
//
// Why this block exists: until now, when the chat agent searched the corpus mid-answer, the
// retrieved rows went to the model as JSON and the MODEL typed out the creator handles and the
// view counts in its prose. That makes a citation model output — a thing that can be plausibly
// wrong. This block renders the SAME rows the tool returned, straight from the tool's structured
// result, so the numbers on screen are the numbers the database returned and the model never
// touches them. Same reason the skill cards carry a ProofReceipt instead of a written-out claim.
//
// Only CITABLE rows reach here (corpus-tool.ts computes the warrant): an ungrounded search emits
// no block at all, because a source card is itself an assertion that these rows are relevant.

export const CorpusReferenceSchema = HookProofSchema.extend({
  /** What the creator actually said in the opening line (the template is its generalized form). */
  spokenHook: z.string().nullable(),
  format: z.string().nullable(),
  /** The visual SETTING (greenscreen / studio_set / …) — a setting taxonomy, not a first-frame device. */
  visualSetting: z.string().nullable(),
  editingStyle: z.string().nullable(),
});

export const CorpusReferencesBlockSchema = z.object({
  type: z.literal("corpus-references"),
  props: z.object({
    /** What was searched — shown so the creator can see WHY these rows are the answer. */
    query: z.string(),
    /**
     * What these rows entitle the answer to claim. Mirrors the tool's warrant, minus "none":
     * an ungrounded batch never becomes a card.
     *  • topical    — these are examples ABOUT the subject; the header says so.
     *  • structural — these are proven SHAPES from other subjects; the header says THAT instead,
     *    so a cross-niche pattern is never read as evidence about the creator's topic.
     */
    warrant: z.enum(["topical", "structural"]),
    /** The facet constraints the search actually applied (rendered as chips; absent ⇒ none). */
    filters: z.record(z.string(), z.string()).optional(),
    sources: z.array(CorpusReferenceSchema).min(1),
    /**
     * Drawn under the answer's words, wherever the block sits (CHAT_LIBRARY_PREFETCH, Task 15): the rows a
     * prefetched answer names, sent when its words end. Absent: the block keeps its place, as before.
     */
    under: z.literal(true).optional(),
  }),
});

export type CorpusReference = z.infer<typeof CorpusReferenceSchema>;
export type CorpusReferencesBlock = z.infer<typeof CorpusReferencesBlockSchema>;

/** Source cards rendered per search — a citation, not a search-results page. */
export const MAX_REFERENCE_CARDS = 4;

/**
 * The citation for a search's rows, built from the rows themselves: the chat loop's `search_corpus` and the live
 * `find_videos` draw the same card, and its numbers are the database's, never the model's. The caller decides the
 * warrant (an ungrounded search draws no card) and passes the facets it applied.
 */
export function corpusReferencesBlock(
  query: string,
  warrant: "topical" | "structural",
  rows: readonly RetrievedExample[],
  filters?: Record<string, string>,
  opts: { under?: boolean } = {},
): CorpusReferencesBlock {
  return {
    type: "corpus-references",
    props: {
      query,
      warrant,
      ...(filters && Object.keys(filters).length > 0 ? { filters } : {}),
      ...(opts.under ? { under: true as const } : {}),
      sources: rows.slice(0, MAX_REFERENCE_CARDS).map((e) => ({
        handle: e.handle ?? "",
        videoUrl: e.videoUrl,
        coverUrl: e.coverUrl,
        hookTemplate: e.hookTemplate,
        spokenHook: e.spokenHook,
        archetype: e.hookArchetype,
        format: e.format,
        visualSetting: e.visualSetting,
        editingStyle: e.editingStyle,
        multiplier: e.multiplier,
        views: e.views,
        baselineLabel: e.baselineLabel,
        // Retrieval's own §11c label. Not recomputed here — the card must not invent a
        // match claim the pipeline never made.
        fitLabel: e.fitLabel,
      })),
    },
  };
}

// ─── Brought-card block (the ＋ door — "Test something of your own") ────────────
/**
 * A stimulus the CREATOR brought — a pasted hook, script or caption — and the room's measured
 * read of it. Every other card block records something a SKILL generated; this one records
 * something that arrived from outside the product and was screened.
 *
 * WHY IT HAS TO EXIST (the orphan-seal trap, 2026-07-28): `/api/tools/react` persists a SEAL
 * and nothing else. Seals are only ever read THROUGH a descriptor (`snapshotFor` →
 * `descriptors.find(...)` → `persistedSeals[d.conceptText.trim()]`), and descriptors derive
 * purely from rendered card blocks (`buildAmbientDescriptors`). So a brought stimulus with no
 * block gets no descriptor, its seal is orphaned, and the row it was supposed to become renders
 * NOWHERE. Reusing `hook-card` was the alternative and was rejected: its schema REQUIRES a
 * `mechanism` (a named attention mechanism) and a `rank`, neither of which exists for a text
 * nobody generated — so it could only be filled by inventing one. This block claims exactly
 * what ran and nothing more.
 *
 * Honesty spine:
 *  - `band` + `fraction` are the ROOM's real aggregate (`aggregateFlash`), always measured — the
 *    Flash panel ran, which is what the creator paid a credit for. There is no `provenance` field
 *    because there is no projected variant of this card: it cannot exist before a run.
 *  - `lens` is the behaviour the run scored, so the renderer words the count in the run's own verb
 *    instead of assuming "stopped" (a `finish` run that said "stopped" would re-word the engine's
 *    claim into one it never made — the ProofUnit `verb` lesson).
 *  - `slice` is present only when the ARM screen asked about ONE archetype and the projection could
 *    honour it. Both numbers then ride together: the slice's own stop rate is what the board row
 *    shows, and the room's fraction is what the panel measured. Neither stands in for the other.
 */
export const BroughtCardBlockSchema = z.object({
  type: z.literal("brought-card"),
  props: z.object({
    /** What the creator brought, verbatim. ALSO the ambient descriptor's concept text and the
     *  `sim_seals` key, which is what links this card to its sealed row — they must not drift. */
    stimulus: z.string(),
    /** Which door it came through — "draft" (a hook / script / caption). Video never lands here:
     *  a tested video is read straight off the seal store by `analysisId`, no descriptor needed. */
    kind: z.enum(["draft", "hook", "idea", "script"]),
    /** The behaviour this run scored (⑤'s loud dial) — the verb the count is stated in. */
    lens: z.enum(["stop", "finish", "share", "follow", "buy"]),
    band: z.enum(["Strong", "Mixed", "Weak"]),
    fraction: z.string(), // the room's honest "N/10 stop"
    scrollQuote: z.string(),
    model: z.literal("sim1-flash"), // react is Flash-and-text-only; there is no Max text path yet
    /** How they encountered it (⑤'s scene dial), as the run was armed. */
    scene: z.string().optional(),
    /**
     * Present ⇒ the ARM screen asked about ONE slice. `honored` says whether the projection could
     * answer it: true carries that slice's own rate + headcount (what the board row shows), false
     * carries the REASON. The un-honoured case is recorded rather than dropped on purpose — the
     * room's fraction is not a stand-in for a slice's, so the card has to be able to say the
     * question went unanswered instead of quietly presenting a different one (fail visible).
     */
    slice: z
      .object({
        archetype: z.string(),
        label: z.string(),
        honored: z.boolean(),
        stopPct: z.number().optional(),
        total: z.number().optional(),
        reason: z.string().optional(),
      })
      .optional(),
    /** The run's own 10-persona reaction (real registry archetypes) — feeds the Lens cast. */
    personas: z.array(ReactionPersonaSchema).optional(),
    /** The Stage-2 N-individual projection, when the signature carries the v2 axes. */
    population: PopulationAggregateSchema.optional(),
  }),
});

export type BroughtCardBlock = z.infer<typeof BroughtCardBlockSchema>;

// ─── Run header block ─────────────────────────────────────────────────────────
/**
 * The turn's RUN STAMP — which skill produced it, and the inputs its intro line cites.
 *
 * Persisted as the FIRST block of a skill run's assistant message so a reloaded thread can
 * rebuild the voice layer (ThreadIntro + the collapsed stage receipt) that was previously
 * derived client-side and therefore vanished on reload. The outro text already persisted as a
 * `markdown` block; the intro and the receipt did not, so a reloaded turn was a bare card dump.
 *
 * ⚠️ `skill` is the DISPLAY namespace (`ChatTurnKind` / SKILL_RUN_META / STAGE_PLANS keys —
 * "ideas", PLURAL), never the composer `ToolId` ("idea", singular). The two namespaces differ in
 * exactly this one id, and a cast between them cannot fail at compile time — that is precisely how
 * F-017 shipped (a tile armed a tool no branch matched and fell through to the paid video Test).
 * Kept as a plain string enum here so the schema stays server-importable with no React dependency.
 */
export const RunHeaderBlockSchema = z.object({
  type: z.literal("run-header"),
  props: z.object({
    /** ChatTurnKind — "ideas" | "hooks" | "script" | "remix" | "explore" | "account" | "test" | … */
    skill: z.string(),
    /** The audience the run was aimed at, as named on the intro line. */
    audienceLabel: z.string().optional(),
    /** "tiktok" | "instagram" | "youtube" — the intro's platform word. */
    platform: z.string().optional(),
    /** The input hook a script run was built from (introLine cites it). */
    hookLine: z.string().nullable().optional(),
  }),
});

export type RunHeaderBlock = z.infer<typeof RunHeaderBlockSchema>;

/**
 * How a chat turn ended, when it did not simply finish (spec 2026-12-07-chat-turn-durability §4.3).
 * `stopped`: the creator pressed Stop; `cut-off`: an error or the soft deadline ended it, and
 * `deliveredSkills` lists the skills whose cards were saved, so "Retry the rest" binds none of them;
 * `resumed`: a marker appended when "Retry the rest" starts, naming the cut-off turn it continues.
 */
export const TurnStatusBlockSchema = z.object({
  type: z.literal("turn-status"),
  props: z.object({
    status: z.enum(["stopped", "cut-off", "resumed"]),
    turnId: z.string().uuid(),
    deliveredSkills: z.array(z.string().max(32)).max(8).optional(),
  }),
});

export type TurnStatusBlock = z.infer<typeof TurnStatusBlockSchema>;

export function turnStatusBlock(
  status: TurnStatusBlock["props"]["status"],
  turnId: string,
  deliveredSkills?: string[],
): TurnStatusBlock {
  return {
    type: "turn-status",
    props: { status, turnId, ...(deliveredSkills ? { deliveredSkills } : {}) },
  };
}

/**
 * Which version of a turn the creator chose (spec 2026-12-07-chat-regenerate-edit §4.2): the user row id
 * of the chosen version's question, in an assistant row of its own. Read only by the version resolver
 * (`src/lib/threads/turn-versions.ts`); never drawn, never replayed.
 */
export const TurnChoiceBlockSchema = z.object({
  type: z.literal("turn-choice"),
  props: z.object({
    chosen: z.string().uuid(),
  }),
});

export type TurnChoiceBlock = z.infer<typeof TurnChoiceBlockSchema>;

export function turnChoiceBlock(chosen: string): TurnChoiceBlock {
  return { type: "turn-choice", props: { chosen } };
}

/**
 * The links a web answer came from (spec 2026-12-07-chat-step-progress §4.4): each cited by the answer AND
 * returned by the search (`sourcesOf`, web-tool.ts). The new look draws them as one row under the answer;
 * the legacy look draws nothing.
 */
export const WebSourcesBlockSchema = z.object({
  type: z.literal("web-sources"),
  props: z.object({
    sources: z
      .array(
        z.object({
          url: z.string().max(MAX_WEB_SOURCE_URL).refine((u) => hostOf(u) !== null, "an http(s) address"),
          title: z.string().max(200).optional(),
        }),
      )
      .min(1)
      .max(MAX_WEB_SOURCES),
  }),
});

export type WebSourcesBlock = z.infer<typeof WebSourcesBlockSchema>;

export function webSourcesBlock(sources: readonly WebSource[]): WebSourcesBlock {
  return {
    type: "web-sources",
    props: { sources: sources.slice(0, MAX_WEB_SOURCES).map((s) => ({ url: s.url, ...(s.title ? { title: s.title } : {}) })) },
  };
}

// ─── Union ────────────────────────────────────────────────────────────────────

export const BlockUnionSchema = z.discriminatedUnion("type", [
  MarkdownBlockSchema,
  RunHeaderBlockSchema,
  BandBlockSchema,
  PersonasBlockSchema,
  IdeaCardBlockSchema,
  HookCardBlockSchema,
  ScriptCardBlockSchema,
  RemixCardBlockSchema,
  OutlierGridBlockSchema,
  MultiAudienceReadBlockSchema,
  PersonaChatTurnBlockSchema,
  AccountReadBlockSchema,
  InputRequestBlockSchema,
  CorpusReferencesBlockSchema,
  BroughtCardBlockSchema,
  ProfileReadBlockSchema,
  ReactionDistributionBlockSchema,
  PredictionGaugeBlockSchema,
  VideoTestCardBlockSchema,
]);

export type BlockUnion = z.infer<typeof BlockUnionSchema>;
