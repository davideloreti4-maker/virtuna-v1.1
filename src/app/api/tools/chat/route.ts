/**
 * /api/tools/chat — Open-chat SSE route (Plan 05-01, Task 2).
 *
 * POST — authenticate, load profile (cold-start safe), get/create the user's
 *         open thread, persist the user turn, stream a profile-grounded Qwen
 *         markdown answer token-by-token, persist the assistant turn, and emit
 *         a structured `coldStart` meta frame so Plan 05-03 can gate the
 *         one-time nudge UI (D-08).
 *
 * THREAD-03 / D-07/D-08:
 *   - Grounded via assembleBundle({mode:"chat"}) + KC_CHAT_SYSTEM_PROMPT (inside runner).
 *   - Cold-start degrades to platform baselines (open chat still works, D-08).
 *   - Persists both turns as `markdown` blocks in the single open thread (type:"open").
 *
 * Security (mirrors hooks/ideas route posture):
 *   - Auth enforced before any DB read (user_id from session only, never body)
 *   - Server-side ask length cap (independent of client)
 *   - Platform normalised to allowed enum
 *   - insertMessage re-validates blocks at write boundary (D-14)
 *   - Qwen-only (getQwenClient + roleModel from qwen/roles.ts — inside chat-runner)
 *   - Rate-limit deferred to v2 (auth + ask-cap are v1 boundary)
 *
 * SSE STREAM:
 *   event: dispatch { skill: string }   — the agent committed to a skill run (display key)
 *   event: step  { id, kind, detail?, status } — what the chat is doing: a library search, a web lookup, a
 *                                         page read, a card being composed (chat-steps.ts); live only
 *   event: run-step { id, words, status, evidence? } — the turn's checkpoints (run-steps.ts), derived by its
 *                                         recorder from the frames, blocks and skill ends it sends; kept on
 *                                         the question row and the answer's last row
 *   event: meta  { coldStart: boolean, turnId: string } — cold-start signal (D-08) + the turn's id;
 *                                         emitted FIRST
 *   event: token { delta: string }       — per-token text chunk
 *   event: done  { }                     — stream complete
 *   event: error { message: string, resumable?: true } — the turn broke: always "The answer was cut
 *                                         off." (the provider's message is logged, never sent);
 *                                         `resumable` only when its cut-off row was saved, so "Retry the
 *                                         rest" has a turn to continue
 *
 * TURN DURABILITY (spec 2026-12-07-chat-turn-durability-design.md): every agent turn is saved as it
 * ended. Done → today's rows; Stop → what streamed + a `stopped` status row; an error or the 270 s
 * soft deadline → what streamed + a `cut-off` status row. Paid cards are written by the loop at
 * delivery (`persistRun`), before their bill. Every assistant row's id is derived from the turnId,
 * so a row written twice is kept once. A creator who leaves without Stop gets the turn finished and
 * saved in the background (`keepAlive`). "Retry the rest" posts `resumeOf: <cut-off turnId>`: no user
 * row, no paid skill bound once any card landed (words only; a cut-off before any card binds as usual),
 * a note to the model, and a `resumed` marker row whose derived id refuses a second resume (409, as
 * does any turn but the latest unresumed cut-off).
 *
 * REGENERATE AND EDIT (spec 2026-12-07-chat-regenerate-edit-design.md §5.1): `replaces: <question row id>`
 * re-runs the thread's last turn as a new version (Try again: its own ask, its skill pinned by the client;
 * Edit: new words). The new question names the one it replaces; the model replays the thread's current
 * path without that turn, on a fresh seed. `chosen: <question row id>` is the version of the last turn on
 * screen when a send was made: written as a `turn-choice` row when the thread does not hold it yet.
 */

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { maybeMockSkillRun } from "@/lib/tools/mock/mock-sse";
import { createOpenThreadLazy, getOpenThread, setThreadTitleIfEmpty } from "@/lib/threads/threads";
import {
  findMessage,
  insertMessage,
  insertMessageOnce,
  insertUserTurnUnlessRepeat,
  loadMessages,
  type HydratedMessage,
  type MessageRow,
} from "@/lib/threads/messages";
import { sourceIdForAnchor } from "@/lib/grounding/anchor-source";
import { deriveRowId, parseTurnId } from "@/lib/threads/turn-ids";
import { planReplacement, resolveVersions, withoutGroup, type ReplacePlan } from "@/lib/threads/turn-versions";
import { TRY_AGAIN_PINS } from "@/lib/thread-next/turn-ops";
import { TurnControl } from "@/lib/tools/turn-control";
import { TurnRecord } from "@/lib/tools/turn-record";
import { keepAlive } from "@/lib/server/keep-alive";
import { createLogger } from "@/lib/logger";
import { runHeaderBlock } from "@/lib/tools/run-header";
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { questionRunWriter, writeAnswerSteps } from "@/lib/run-steps/question-run";
import { openChatPriorTurns, MAX_PRIOR_TURNS } from "@/lib/threads/chat-prior-turns";
import { readThreadSummaries } from "@/lib/threads/thread-summary-store";
import { foldMayBeDue, isThreadSummaryEnabled, windowFor, type ChatWindow } from "@/lib/threads/thread-summary";
import { foldThreadSummary } from "@/lib/threads/fold-thread-summary";
import { runChatPipeline, isColdStart } from "@/lib/tools/runners/chat-runner";
import {
  runChatAgentStream,
  sanitizeCards,
  type ChatAgentPriorTurn,
  type ChatAgentStreamInput,
  type PrefetchedSearch,
  type SkillBilling,
} from "@/lib/tools/chat-agent-loop";
import { CHAT_SEED, chatModel, qwenStreamComplete } from "@/lib/tools/chat-model";
import { FREE_SKILL_TOOLS, type SkillToolArgs } from "@/lib/tools/skill-dispatch";
import { isChatApifyToolsEnabled, isChatLibraryPrefetchEnabled, isChatRouterEnabled } from "@/lib/tools/router/flags";
import { PREFETCH_WAIT_MS, prefetchQuery, sourcesAsk, startLibraryPrefetch, waitForPrefetch } from "@/lib/tools/router/library-prefetch";
import { routeTurn } from "@/lib/tools/router/router";
import { decideRoute, type Decision } from "@/lib/tools/router/decide";
import { cardsOnScreen } from "@/lib/tools/router/cards-on-screen";
import { isGeneratorRoute, type GeneratorRoute, type Route } from "@/lib/tools/router/route-schema";
import { findOpenAsk, newAskId, parseAskAnswer, resolveAskAnswer, routerPanelBlock } from "@/lib/tools/ask-user";
import { parseVideoLink, type VideoLink } from "@/lib/platform/video-link";
import { turnChoiceBlock, turnStatusBlock, type MarkdownBlock, type TurnStatusBlock } from "@/lib/tools/blocks";
import { guessSkill } from "@/lib/tools/pre-router";
import { detectRepeatAsk, isRepeatAskPinEnabled } from "@/lib/tools/repeat-ask";
import { detectGuessPin, isGuessPinEnabled } from "@/lib/tools/guess-pin";
import { addCountHint, isCountHintEnabled } from "@/lib/tools/count-hint";
import { addCompareHint, isCompareHintEnabled } from "@/lib/tools/compare-hint";
import { isProseCallPinEnabled } from "@/lib/tools/prose-call";
import { billUsage, chatGate, creditGate, quotaRefusalBody, quotaRefusalMessage } from "@/lib/billing/credit-gate";
import type { BillableAction } from "@/lib/pricing";
import type { QuotaUser } from "@/lib/billing/quota";
import type { NumenTier } from "@/lib/whop/config";
import { isProductSealed } from "@/lib/onboarding/product-seal";
import { assembleBundle } from "@/lib/kc/assembler";
import { KC_CHAT_SYSTEM_PROMPT } from "@/lib/kc/compiled";
import { kcStamp } from "@/lib/kc/kc-stamp";
import { resolveThreadAudience } from "@/lib/audience/resolve-thread-audience";
import { buildAudienceGroundingLine } from "@/lib/audience/audience-grounding";
import { applyCreatorPersona } from "@/lib/audience/apply-creator-persona";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { rateLimitGuard } from "@/lib/http/rate-limit";
import { ARCHETYPES, type Archetype } from "@/lib/engine/wave3/persona-registry";
import { creatorNiche, type ProfileRow } from "@/lib/kc/profile-role-map";
import { metered, noteUsageUser } from "@/lib/billing/usage-context";
import { markDelivered } from "@/lib/billing/cost-ledger";

// The writing calls think first on qwen4-max (creative.ts): about a minute a run, more in a chat turn.
export const maxDuration = 300;

const log = createLogger({ module: "tools.chat" });

/**
 * The one line a creator sees when a turn breaks (spec §4.5). A provider's own message never reaches
 * the screen; it is logged with the turnId instead.
 */
const CUT_OFF_MESSAGE = "The answer was cut off.";

/**
 * A replacement's seed (spec 2026-12-07-chat-regenerate-edit §5.1 step 6): never the chat's fixed one, so a
 * Try again at temperature 0.3 is not a near-copy of the answer it replaces.
 */
function freshSeed(): number {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 2_147_483_647;
  return n === CHAT_SEED ? n + 1 : n;
}

type Chip = NonNullable<MarkdownBlock["props"]["chip"]>;

/** The chip a stored question row was sent with (final review 2026-12-08), or undefined. */
function chipOf(row: HydratedMessage | undefined): Chip | undefined {
  if (row?.role !== "user") return undefined;
  const block = row.blocks.find((b): b is MarkdownBlock => b.type === "markdown");
  return block?.props.chip;
}

/** What a question row stores of the chip it was sent with: its skill, and each rider only when present. */
function chipRider(skill: string | undefined, anchor: string | undefined, cards: string[] | undefined): { chip?: Chip } {
  if (!skill) return {};
  return { chip: { skill, ...(anchor ? { anchor } : {}), ...(cards ? { cards } : {}) } };
}

/**
 * The first TikTok or Instagram video link in a message (CHAT_ROUTER). `parseVideoLink` judges one link and refuses
 * any text with a space in it, so "can you remix this <link>" is read word by word, with the punctuation a sentence
 * puts around a link taken off.
 */
function videoLinkIn(text: string): VideoLink | null {
  for (const word of text.split(/\s+/)) {
    const link = parseVideoLink(word.replace(/^[(<"'“‘]+/, "").replace(/[)>"'”’.,!?;:]+$/, ""));
    if (link) return link;
  }
  return null;
}

/**
 * A routed run's arguments (CHAT_ROUTER), held to the caps the loop puts on a model-written call (chat-agent-loop.ts
 * `parseSkillArgs`: topic 2,000, anchor 5,000, the pack through `sanitizeCards`). The loop runs a routed decision's
 * args as given, and they can carry a card line, an earlier message or a panel's stored intent.
 */
const ROUTED_TOPIC_CAP = 2000;
const ROUTED_ANCHOR_CAP = 5000;
function routedRunArgs(args: SkillToolArgs): SkillToolArgs {
  const topic = args.topic?.trim().slice(0, ROUTED_TOPIC_CAP);
  const cards = sanitizeCards(args.cards);
  return {
    ...(topic ? { topic } : {}),
    ...(args.anchor ? { anchor: args.anchor.slice(0, ROUTED_ANCHOR_CAP) } : {}),
    ...(args.count ? { count: args.count } : {}),
    ...(cards ? { cards } : {}),
  };
}

/** What the turn's race resolves with when it ended early while the loop was still working (I1). */
const ENDED_EARLY: unique symbol = Symbol("ended early");

/**
 * What a "Retry the rest" turn tells the model (spec §4.5). Appended to the assembled bundle, never to
 * `currentAsk`: the creator did not type it, and the app must not quote it back as their words.
 */
const RESUME_NOTE =
  "\n\n[App note] Your previous answer was cut off. Continue it from where it stopped. The cards on screen are already delivered; do not make them again.";

/** Server-side persona-grounding shape — mirrors ChatPipelineInput.personaGrounding. */
type PersonaGrounding = {
  archetype: Archetype;
  /** Present = post-reaction "Ask them why →"; ABSENT = meet-mode introduction (idle room, no concept yet). */
  reactionToConcept?: { verdict: "stop" | "scroll"; quote: string };
  /** Required alongside reactionToConcept; never present in meet-mode. */
  conceptText?: string;
  /** The persona's real display name (The Room, Task A) — server-capped, optional. */
  personaName?: string;
};

/** Server-side cap on the persona concept/quote anchors (WARNING-5 — no new boundary). */
const PERSONA_TEXT_CAP = 2000;

/** Tight cap on the persona name (a first-name label, not free text) — trims + bounds it. */
const PERSONA_NAME_CAP = 60;

/**
 * Validate + length-cap the optional personaGrounding from the request body. Returns null
 * when absent or malformed (the route then runs the byte-identical open-chat path). archetype
 * MUST be a known registry enum; verdict MUST be stop|scroll; concept/quote are capped.
 */
function parsePersonaGrounding(raw: unknown): PersonaGrounding | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  const archetype = g.archetype;
  if (typeof archetype !== "string" || !ARCHETYPES.includes(archetype as Archetype)) return null;
  // Optional persona name (The Room, Task A) — trim + cap. Absent/blank → omitted, and the runner
  // degrades to the byte-identical archetype-only prompt.
  const rawName = typeof g.personaName === "string" ? g.personaName.trim().slice(0, PERSONA_NAME_CAP) : "";
  const named = rawName.length > 0 ? { personaName: rawName } : {};
  const reaction = g.reactionToConcept;
  if (reaction == null) {
    // MEET-MODE (idle "Meet your room" chat): no reaction, no concept — the persona introduces
    // itself in-voice. conceptText is deliberately DROPPED so an unanchored concept can never
    // reach the runner outside a reaction.
    return { archetype: archetype as Archetype, ...named };
  }
  if (typeof reaction !== "object") return null;
  const r = reaction as Record<string, unknown>;
  const verdict = r.verdict;
  if (verdict !== "stop" && verdict !== "scroll") return null;
  const quote = typeof r.quote === "string" ? r.quote.slice(0, PERSONA_TEXT_CAP) : "";
  const conceptText = typeof g.conceptText === "string" ? g.conceptText.slice(0, PERSONA_TEXT_CAP) : "";
  if (conceptText.length === 0) return null;
  return {
    archetype: archetype as Archetype,
    reactionToConcept: { verdict, quote },
    conceptText,
    ...named,
  };
}

/**
 * The gate + till the chat agent charges a dispatched skill through.
 *
 * Deliberately a thin wrapper over the SAME `creditGate` / `billUsage` / `quotaRefusalMessage` the
 * dedicated skill routes call: the admission rules and the refusal wording all have one
 * implementation, so "ask the agent for hooks" and "press the Hooks skill" can never quietly become
 * two different products. The only difference is the SHAPE of a refusal — a route returns a 402, but
 * a turn that is already streaming cannot, so the honest sentence goes back as a tool result for the
 * model to relay (chat-agent-loop.ts hands it over with an instruction not to fake the result).
 */
function skillBilling(supabase: Awaited<ReturnType<typeof createClient>>, user: QuotaUser): SkillBilling {
  return {
    gate: async (action: BillableAction) => {
      const { refusal, verdict } = await creditGate(supabase, user, action);
      if (refusal) {
        return {
          allowed: false,
          reason: quotaRefusalMessage(verdict),
          tier: verdict.tier,
          // The same body the 402 carries, so the client can raise the SAME wall dialog. Rebuilt
          // rather than read off `refusal` (a Response whose body is a stream we would consume).
          quota: quotaRefusalBody(verdict),
        };
      }
      return { allowed: true, tier: verdict.tier };
    },
    // Best-effort by contract (billUsage swallows + logs its own failures) — a delivered pack of
    // cards outranks our accounting, exactly as on every other route. Kept alive on its own: a run
    // whose row was being written when the turn ended early is billed after the route has stopped
    // waiting for the loop, and the platform must not drop that bill with the response.
    bill: async (action: BillableAction, tier?: NumenTier | null) => {
      const billed = billUsage({ userId: user.id, action, tier });
      keepAlive(billed);
      await billed;
    },
  };
}

// ── Constants ─────────────────────────────────────────────────────────────────

/** Server-side ask cap — independent of client validation (mirrors analyze/[id]/chat). */
const MAX_MESSAGE_LENGTH = 2000;

/**
 * Chat-as-agent dispatch flag (default OFF). When on, an OPEN-chat turn is first handed to the
 * skill-dispatch model (skill-dispatch.ts): if the creator asked for content it can name, the model
 * runs that skill (generate_ideas / generate_hooks / write_script) and its real card-blocks land in
 * THIS thread like any other message — no manual skill selector. Paid runs are leashed inside
 * runSkillDispatch. When the model runs NO skill (pure chat / strategy talk), the route falls back to
 * the existing grounded runChatPipeline, so the plain-chat answer is never degraded.
 *
 * Persona / meet-mode is EXCLUDED (a viewer reacts in-voice; it does not orchestrate skills) — mirrors
 * the corpus-tool exclusion. Flag OFF → byte-identical to the shipped open-chat + persona paths.
 */
function isChatAgentDispatchEnabled(): boolean {
  // Default ON (shipped 2026-07-17). Set CHAT_AGENT_DISPATCH="false" to disable.
  return process.env.CHAT_AGENT_DISPATCH !== "false";
}

/**
 * Grounding-as-a-tool flag (default OFF, independent lever). When on, the streaming agent loop binds
 * the corpus `search_corpus` tool so the model can pull real proven examples mid-answer. Mirrors the
 * `GROUNDING_CHAT_TOOL` gate `runChatPipeline` used for its (now-replaced) corpus pre-flight.
 */
function isCorpusChatToolEnabled(): boolean {
  // Default ON (shipped 2026-07-17). Set GROUNDING_CHAT_TOOL="false" to disable.
  return process.env.GROUNDING_CHAT_TOOL !== "false";
}

/**
 * Composed-card output flag (Phase 2). When on, the loop binds `emit_card` and the model may answer
 * with composed cards instead of prose.
 *
 * DEFAULT ON since 2026-08-14 (owner ruling). Set COMPOSED_CARDS="false" to kill it — the house
 * `!== "false"` switch, so a half-set environment stays ON rather than silently reverting to prose.
 *
 * It shipped default-OFF while "the contract has not been measured against a live model yet" was
 * true. It is no longer true. Measured on a prod build, signed in, ISOLATED threads, n=36:
 *
 *     before the comparison hint (#498)    9/36 · 25.0%
 *     after                               22/36 · 61.1%
 *
 * ⚠️ Read that as a per-ASK rate, never a pooled one — three ask shapes card 6/6 and one still
 * cards 0/6 (`docs/HANDOFF-2026-08-13-comparison-hint.md` §2). 61% is the mean of a bimodal thing.
 *
 * ⚠️ This flip changes NOTHING in production today. The deployed build is `1be28832` (2026-08-07),
 * 313 commits behind, and it contains no `emit_card`, no recipes and no read of this variable at
 * all. Git is disconnected from Vercel by owner ruling, so merging does not ship. This is a
 * DEPOSIT: it makes composed cards ON at whatever moment a deploy next happens, with no env-var
 * step left to forget — the same shape as the funnel instrumentation in #497.
 *
 * Server-side only — no client half reads it, so flipping it needs a redeploy but no build.
 */
function isComposedCardsEnabled(): boolean {
  return process.env.COMPOSED_CARDS !== "false";
}

/**
 * Stage B "one brain" flag (default ON since 2026-08-16; NEXT_PUBLIC_ENGINE_ONE_BRAIN=false goes
 * dark). ONE lever for the stage: B1 (card CTAs through this route with a pinned skill + a
 * data-carried anchor), B2 (the `cards` slot on the generator schemas + chip-carried packs), B3
 * (the `predispatch` frame). NEXT_PUBLIC_ on purpose: the client half (CTA routing in
 * composer.tsx) reads the same variable, inlined at build time — so flipping it in an env needs
 * a REDEPLOY to reach the client, which env changes need here anyway (memory: env vars are
 * write-only + need a redeploy).
 */
function isOneBrainEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENGINE_ONE_BRAIN !== "false";
}

/** Cap on client-carried prior turns (meet-mode ephemeral context — see POST). */
const MAX_CLIENT_PRIOR_TURNS = 20;

/**
 * Validate + cap the CLIENT-carried prior turns. Honored ONLY in meet-mode when no thread
 * exists (the ephemeral path): it is the same data the DB path would supply, just carried by
 * the drawer because there is no row to read. Rides assembleBundle's fenced anchor exactly
 * like DB turns — never raw into the system prompt.
 */
function parseClientPriorTurns(raw: unknown): Array<{ role: "user" | "assistant"; text: string }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ role: "user" | "assistant"; text: string }> = [];
  for (const t of raw.slice(-MAX_CLIENT_PRIOR_TURNS)) {
    if (!t || typeof t !== "object") continue;
    const role = (t as Record<string, unknown>).role;
    const text = (t as Record<string, unknown>).text;
    if ((role === "user" || role === "assistant") && typeof text === "string" && text.length > 0) {
      out.push({ role, text: text.slice(0, MAX_MESSAGE_LENGTH) });
    }
  }
  return out;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  };
}

// ── GET /api/tools/chat?archetype=… ─────────────────────────────────────────────
// Sub-thread rehydration (P9 / D-03): returns the prior persona-chat-turn turns for
// the given archetype in the user's open thread, so the drawer re-appears on reopen.
// Auth-gated; archetype validated against the registry enum. No body, read-only.

export async function GET(request: Request): Promise<Response> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const archetype = url.searchParams.get("archetype");
  if (!archetype || !ARCHETYPES.includes(archetype as Archetype)) {
    return Response.json({ error: "valid archetype is required" }, { status: 400 });
  }

  // READ-ONLY: never create a thread from a GET. Under the NEW_THREAD_SENTINEL pointer
  // getOpenThread returns null (no row exists yet) — rehydration is simply empty. The old
  // createOpenThreadLazy here minted a fresh open thread on EVERY drawer open (verified live:
  // four spam rows in four minutes), scattering sub-threads across them.
  const openThread = await getOpenThread(user.id);
  if (!openThread) return Response.json({ turns: [] });
  const hydratedMessages = await loadMessages(openThread.id);
  const turns = hydratedMessages.flatMap((msg) =>
    msg.blocks
      .filter(
        (b): b is { type: "persona-chat-turn"; props: { archetype: string; role: "user" | "assistant"; text: string } } =>
          b.type === "persona-chat-turn" &&
          (b as { props: { archetype?: unknown } }).props.archetype === archetype,
      )
      .map((b) => ({
        role: (b as { props: { role: "user" | "assistant" } }).props.role,
        text: (b as { props: { text: string } }).props.text,
      })),
  );

  return Response.json({ turns });
}

// ── POST /api/tools/chat ──────────────────────────────────────────────────────

/**
 * Kept alive from its first line (turn durability, final review). With `supportsCancellation` on, Vercel
 * ends the function when the browser disconnects, except work handed to `after()` / `waitUntil`. The
 * steps before the stream exists (auth, profile, thread, the user row, a resume's marker) take a few
 * hundred ms; cut there, a creator who left would get the ask saved with no answer, a Stop would leave
 * no `stopped` row, and a resume would have spent its marker (409 for good). The hold is released on
 * every way out: by then a stream's own work is registered (`keepAlive(work)` runs while the stream is
 * constructed, before the handler returns), so the cover passes from one to the other with no gap.
 */
async function handlePost(request: Request): Promise<Response> {
  let release!: () => void;
  keepAlive(new Promise<void>((resolve) => (release = resolve)));
  try {
    return await handleChatTurn(request);
  } finally {
    release();
  }
}

async function handleChatTurn(request: Request): Promise<Response> {
  const supabase = await createClient();

  // ── (1) Auth gate — before any DB read ───────────────────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Named to the usage ledger first thing. A signed-in turn is metered by `chatGate` below (spec 2026-12-08
  // rule 1), which names it too; an anonymous /go visitor's turn is not gated, so this is what names it.
  noteUsageUser(user.id, "chat");
  // The funnel's wall, with the plan (spec 2026-12-10 part 2): a $1 buyer still anonymous gets the paid chat. One
  // read for the whole turn.
  const sealed = await isProductSealed(supabase, user);

  // ── Layer 2 mock short-circuit (dev only) — skip (no fixture stream yet), no engine call ──
  const mock = await maybeMockSkillRun("chat", user.id);
  if (mock) return mock;

  // ── (1b) CSRF guard — Content-Type 415 + cross-origin 403 (WR-01) ─────────
  const guard = csrfGuard(request);
  if (guard) return guard;

  // ── Rate limit (HARDEN-01) — per user, per route; fail-open if unconfigured ──
  const limited = await rateLimitGuard(user.id, "chat");
  if (limited) return limited;

  // ── Usage meter (spec 2026-12-08 rule 1) — a plain chat turn is metered like every skill, so it is admitted
  // here, before the ask is saved or any model runs. A sealed /go visitor (anonymous, no plan) is never gated; an
  // anonymous buyer is.
  const walled = await chatGate(supabase, user, sealed, log);
  if (walled) return walled;

  // ── (2) Parse + validate body ─────────────────────────────────────────────
  let body: {
    ask?: unknown;
    platform?: unknown;
    personaGrounding?: unknown;
    priorTurns?: unknown;
    skill?: unknown;
    anchor?: unknown;
    cards?: unknown;
    turnId?: unknown;
    resumeOf?: unknown;
    replaces?: unknown;
    chosen?: unknown;
    answer?: unknown;
  } = {};
  try {
    body = await request.json();
  } catch {
    // Missing/malformed body — will fail ask validation below
  }

  const rawAsk = typeof body.ask === "string" ? body.ask.trim() : "";
  const rawPlatform = typeof body.platform === "string" ? body.platform : "tiktok";

  // ── (2b) Parse optional personaGrounding (P9 / LIVE-03, D-03) ────────────────
  // The "Ask them why →" chat-with-persona drawer POSTs this. Validated + length-capped
  // server-side (WARNING-5 — independent of the client). archetype must be a known enum.
  // A sealed visitor's turn (anonymous, no plan) always takes the guarded agent loop: persona and meet chat
  // need an audience, which a visitor does not have, and the persona pipeline has no artefact guard. An anonymous
  // $1 buyer has one (spec 2026-12-10 part 2): `sealed` is the route's plan-aware seal.
  const personaGrounding = sealed ? null : parsePersonaGrounding(body.personaGrounding);

  // "Retry the rest" (spec §4.5) names the cut-off turn it continues. Open chat only: persona and meet
  // requests ignore it (they never write a cut-off turn). A resume keeps its chip and Stage B riders
  // (2c, 2d) only while nothing was delivered; see (6c).
  const resumeOf = personaGrounding == null ? parseTurnId(body.resumeOf) : null;
  // Chat regenerate and edit (§5.1): the question of the version a Try again or an Edit replaces, and the
  // version of the last turn on screen when this send was made. Open chat only, as `resumeOf`. A
  // replacement makes its own version current and a resume continues a turn as it stands: neither reads
  // `chosen`.
  const replaces = personaGrounding == null ? parseTurnId(body.replaces) : null;
  const chosen = personaGrounding == null && !replaces && !resumeOf ? parseTurnId(body.chosen) : null;

  // ── (2c) The generator a tapped follow-up chip declared (chat-followups.ts `skill`) ──
  // A chip is a command the creator issued under cards that already fix the subject; its sentence
  // reads as subject-less on its own, so the agent used to push back for a sharper angle and run
  // nothing. The chip's intent therefore rides as DATA and pins the loop's first tool_choice.
  //
  // Passed through as an opaque key, NOT trusted: the loop resolves it against the skills actually
  // bound for THIS user and ignores anything it cannot match — so a hand-crafted body naming a paid
  // skill buys an anonymous visitor nothing (they bind none), and a signed-in caller gets the same
  // gate, price and ledger row that typing the ask would have. A typed message never sets it, which
  // is what keeps ordinary conversational asks byte-identical.
  const chipSkill = typeof body.skill === "string" ? body.skill.slice(0, 32) : undefined;

  // ── (2d) Stage B data riders — honored ONLY beside a declared skill, flag on ──
  // `anchor` is the exact line a card CTA was pressed on (B1); `cards` is the pack a tapped
  // chip refers to (B2). Both are DATA the client can see and the model would otherwise have
  // to reconstruct; both are server-capped here (mirroring the dedicated routes' anchor cap)
  // and injected by the loop into the round-1 pinned call only. Without `skill` there is no
  // pinned call to inject into, so they are dropped — a hand-crafted body gains nothing.
  const ONE_BRAIN = isOneBrainEnabled();
  const chipAnchor =
    ONE_BRAIN && chipSkill && typeof body.anchor === "string"
      ? body.anchor.slice(0, 5000)
      : undefined;
  const chipCards = ONE_BRAIN && chipSkill ? sanitizeCards(body.cards) : undefined;

  if (rawAsk.length === 0) {
    return Response.json({ error: "message is required" }, { status: 400 });
  }

  if (rawAsk.length > MAX_MESSAGE_LENGTH) {
    return Response.json(
      { error: `ask must be at most ${MAX_MESSAGE_LENGTH} characters` },
      { status: 400 },
    );
  }

  // Normalise platform to allowed enum (default tiktok)
  const platform = (
    ["tiktok", "instagram", "youtube"].includes(rawPlatform) ? rawPlatform : "tiktok"
  ) as "tiktok" | "instagram" | "youtube";

  // Turn durability (spec §4.1): the client mints the turnId; an old client gets one minted here.
  const turnId = parseTurnId(body.turnId) ?? crypto.randomUUID();
  // A resume under the cut-off turn's own id would collide with every row that turn wrote; and only
  // the agent path can honour one (unbind what was delivered, tell the model), so with dispatch off
  // it is refused here, before anything is written.
  if (resumeOf && (resumeOf === turnId || !isChatAgentDispatchEnabled())) {
    return Response.json({ error: "nothing to resume" }, { status: 409 });
  }
  // A replacement with a resume, or with dispatch off (only the agent path stores versions), is refused
  // before anything is written.
  if (replaces && (resumeOf || !isChatAgentDispatchEnabled())) {
    return Response.json({ error: "nothing to replace" }, { status: 409 });
  }

  // ── (3) Load creator profile (cold-start safe — D-08) ────────────────────
  const { data: rawProfileRow } = await supabase
    .from("creator_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  const profileRow = rawProfileRow as unknown as ProfileRow | null;

  // ── (4) Cold-start signal computed route-side (D-08) ─────────────────────
  // isColdStart is exported from the runner and mirrors assembler.ts isProfileThin.
  // Computing it here (before the stream starts) allows the meta frame to LEAD the stream.
  const coldStart = isColdStart(profileRow);

  // ── (5) Resolve the open thread ───────────────────────────────────────────
  // MEET-MODE (persona grounding without a reaction) never CREATES a thread: under the
  // NEW_THREAD_SENTINEL pointer createOpenThreadLazy minted a fresh row per call (verified
  // live), and a "say hi" introduction is not a reason to spawn a thread. If a real thread
  // is already open the meet turns join its per-archetype sub-thread (continuity with the
  // later "Ask them why" chat); with no thread the chat runs EPHEMERAL (no persistence).
  const isMeet = personaGrounding != null && personaGrounding.reactionToConcept == null;
  const openThread = isMeet ? await getOpenThread(user.id) : await createOpenThreadLazy(user.id);

  // ── (5a) Load active audience (08-04 / D-04 per-thread pin — shared helper) ──
  // thread.active_audience_id: NULL = General default; non-null = load under the session.
  // Falls back to General on a missing id or a load failure (non-fatal). Id is NEVER from
  // the request body — session/thread only (CR-01). No thread (meet-ephemeral) → General.
  const activeAudience = openThread ? await resolveThreadAudience(supabase, openThread, user.id) : null;

  // ── (6) Load prior turns for context anchor (D-01 full running context, D-01a soft cap) ──
  // Open chat → prior `markdown` turns. Persona-grounded chat (P9 / D-03) → prior
  // `persona-chat-turn` turns SCOPED to this archetype (the sub-thread). Either way the
  // running context rides assembleBundle's fenced anchor.
  // Chat piece 4, the rolling summary (spec 2026-12-08-chat-rolling-summary-design.md §4): the open chat's
  // agent path reads the thread's newest summaries beside its rows. Persona, meet and the non-agent path
  // never do (§4.5). A failed read is "no summary" (readThreadSummaries never throws).
  // `agentPath` is also what picks the agent loop at (8a): one predicate, so a summary window exists only on
  // the path that reads it, by construction.
  const agentPath = isChatAgentDispatchEnabled() && personaGrounding == null;
  const summaryOn = !!openThread && agentPath && isThreadSummaryEnabled();
  const [loadedMessages, summaryRows] = await Promise.all([
    openThread ? loadMessages(openThread.id) : Promise.resolve([] as HydratedMessage[]),
    summaryOn && openThread ? readThreadSummaries(supabase, openThread.id) : Promise.resolve([]),
  ]);

  // ── (5b) Versions (spec 2026-12-07-chat-regenerate-edit §5.1, steps 1–3) ──
  // A replacement must name a version of the thread's newest question; anything else is a stale screen.
  const replacePlan: ReplacePlan | null = replaces && openThread ? planReplacement(loadedMessages, replaces, rawAsk) : null;
  if (replaces && (!replacePlan || replacePlan.kind === "refuse")) {
    return Response.json({ error: "nothing to replace" }, { status: 409 });
  }
  // A Try again of a chip's question (its own words) is re-run as the chip asked (final review 2026-12-08):
  // its skill when the body names none, its riders when the body carries none (Stage B, flag on). The
  // body's own values win. An Edit (new words) takes nothing back.
  const replacedRow = replacePlan ? loadedMessages.find((m) => m.id === replaces) : undefined;
  const replacedAsk = (replacedRow?.blocks.find((b): b is MarkdownBlock => b.type === "markdown")?.props.text ?? "").trim();
  const storedChip = replacedRow && replacedAsk === rawAsk ? chipOf(replacedRow) : undefined;
  const askedSkill = chipSkill ?? (storedChip && TRY_AGAIN_PINS.has(storedChip.skill) ? storedChip.skill : undefined);
  // The riders are the chip's own skill's pack and line: taken back only when the send pins that skill. A Try
  // again pinning another one (the client names the turn's last run header's) runs it without them.
  const riders = ONE_BRAIN && askedSkill && storedChip?.skill === askedSkill ? storedChip : undefined;
  const askedAnchor = chipAnchor ?? riders?.anchor;
  const askedCards = chipCards ?? riders?.cards;
  // The version on screen when this send was made: a choice the thread does not hold yet is written first,
  // so the model and the next reload continue from what the creator saw. A stale one is ignored.
  let hydratedMessages: HydratedMessage[] = loadedMessages;
  if (openThread && chosen) {
    const { last } = resolveVersions(loadedMessages);
    const at = last ? last.members.findIndex((m) => m.userRowId === chosen) : -1;
    if (last && at >= 0 && at !== last.current) {
      const id = deriveRowId(turnId, "choice");
      const blocks = [turnChoiceBlock(chosen)];
      await insertMessageOnce(id, openThread.id, "assistant", blocks, kcStamp().kcGenVersion, undefined, { touchThread: false });
      hydratedMessages = [
        ...loadedMessages,
        { id, thread_id: openThread.id, role: "assistant", blocks: blocks as HydratedMessage["blocks"], created_at: new Date().toISOString() },
      ];
    }
  }
  // ── (6b) Retry the rest (spec §4.5) ──
  // Only the thread's LATEST cut-off turn that no `resumed` marker names yet; anything else is 409 (an
  // older turn, a turn that was not cut off, another thread's, or one already resumed). And only while
  // it is still the thread's last turn (owner 2026-12-07, "last turn only"): the marker and the
  // continuation are appended at the thread's end, so after a newer question they would be read back
  // under that question.
  let deliveredSkills: string[] = [];
  if (resumeOf) {
    const statuses = hydratedMessages.flatMap((m) =>
      m.blocks.filter((b): b is TurnStatusBlock => b.type === "turn-status"),
    );
    const resumedIds = new Set(statuses.filter((s) => s.props.status === "resumed").map((s) => s.props.turnId));
    const latestCut = [...statuses].reverse().find((s) => s.props.status === "cut-off" && !resumedIds.has(s.props.turnId));
    const cutAt = hydratedMessages.findIndex((m) =>
      m.blocks.some((b) => b.type === "turn-status" && (b as TurnStatusBlock).props.turnId === resumeOf && (b as TurnStatusBlock).props.status === "cut-off"),
    );
    const askedSince = cutAt >= 0 && hydratedMessages.slice(cutAt + 1).some((m) => m.role === "user");
    if (!openThread || latestCut?.props.turnId !== resumeOf || askedSince) {
      return Response.json({ error: "nothing to resume" }, { status: 409 });
    }
    // The version the creator is continuing is made current first (final review 2026-12-08): a flip saved
    // since the cut-off would otherwise put the marker and the continuation in another version, and the
    // model would continue the wrong answer. Applied to the rows before anything reads them, as `chosen`.
    const cutRowId = hydratedMessages[cutAt]!.id;
    for (const group of resolveVersions(hydratedMessages).groups) {
      const at = group.members.findIndex((m) => m.rows.some((r) => r.id === cutRowId));
      if (at < 0 || at === group.current) continue;
      const id = deriveRowId(turnId, "choice");
      const blocks = [turnChoiceBlock(group.members[at]!.userRowId)];
      await insertMessageOnce(id, openThread.id, "assistant", blocks, kcStamp().kcGenVersion, undefined, { touchThread: false });
      hydratedMessages = [
        ...hydratedMessages,
        { id, thread_id: openThread.id, role: "assistant", blocks: blocks as HydratedMessage["blocks"], created_at: new Date().toISOString() },
      ];
    }
    // The marker is the guard: a second resume of this turn, even one racing this one, hits the same id.
    const { inserted } = await insertMessageOnce(
      deriveRowId(resumeOf, "resumed"),
      openThread.id,
      "assistant",
      [turnStatusBlock("resumed", resumeOf)],
      kcStamp().kcGenVersion,
    );
    if (!inserted) return Response.json({ error: "nothing to resume" }, { status: 409 });
    deliveredSkills = latestCut.props.deliveredSkills ?? [];
  }

  // What the model replays: the current path. A replacement leaves its whole turn out, so the new version
  // is answered as if its question were asked for the first time.
  const versions = resolveVersions(hydratedMessages);
  const pathMessages = replacePlan && versions.last ? withoutGroup(versions.rows, versions.last) : versions.rows;
  // The window (§4.3): the summary that stands for the start of this path, and every entry after it (≤ 40).
  // Selected on `pathMessages`, so a Try again or an Edit keeps the summary (the replaced turn is the newest,
  // never folded) and leaves the replaced turn out, as before.
  const chatWindow: ChatWindow | null = summaryOn ? windowFor(pathMessages, summaryRows) : null;
  if (chatWindow && openThread) {
    log.info("chat window", {
      threadId: openThread.id,
      turnId,
      coverage: chatWindow.coverage,
      tailLength: chatWindow.tailLength,
      sent: chatWindow.turns.length,
      summarized: chatWindow.summary !== null,
    });
  }
  const priorTurns = personaGrounding
    ? openThread
      ? hydratedMessages
          .flatMap((msg) =>
            msg.blocks
              .filter(
                (b): b is { type: "persona-chat-turn"; props: { archetype: string; role: "user" | "assistant"; text: string } } =>
                  b.type === "persona-chat-turn" &&
                  (b as { props: { archetype?: unknown } }).props.archetype === personaGrounding.archetype,
              )
              .map((b) => ({
                role: (b as { props: { role: "user" | "assistant" } }).props.role,
                text: (b as { props: { text: string } }).props.text,
              })),
          )
          .slice(-MAX_PRIOR_TURNS)
      : // Meet-ephemeral (no thread): the drawer carries its own in-session transcript so the
        // persona keeps context across turns — validated + capped, same fenced anchor as DB turns.
        parseClientPriorTurns(body.priorTurns)
    : // Open chat — markdown turns, each dispatching turn carrying the runs it announced (see
      // openChatPriorTurns for why the runs travel with it). The current path (§5.1 step 3).
      // With the rolling summary on, the window above (§4.3); off, today's last 20 entries.
      chatWindow
        ? chatWindow.turns
        : openChatPriorTurns(pathMessages);

  // ── (6c) The chip on a resume ──
  // A chip turn cut off before any card is retried as the chip asked: its sentence is subject-less on
  // its own, so without the pin the model may push back instead of running. Once cards landed the
  // resume finishes in words only (§4.5), so the pin and its riders go.
  const keepChip = !resumeOf || deliveredSkills.length === 0;
  const rawSkill = keepChip ? askedSkill : undefined;
  const rawAnchor = keepChip ? askedAnchor : undefined;
  const rawCards = keepChip ? askedCards : undefined;

  // ── (6d) Part 2: the router (CHAT_ROUTER, spec 2026-12-10-router-askback-tools §3) ──
  // Open chat's agent path, signed in. Flag unset, a sealed visitor, persona or meet: none of this runs, and the turn
  // is today's. An answer to an ask-back panel is resolved against the STORED block (what an option runs is never the
  // body's say-so); one that does not resolve (a stale panel, an index the panel does not have) is a typed message.
  const routerOn = isChatRouterEnabled() && agentPath && !sealed;
  const askAnswer = routerOn && openThread ? parseAskAnswer(body.answer) : null;
  const openAsk = askAnswer ? findOpenAsk(pathMessages, askAnswer.askId) : null;
  const answered = openAsk && askAnswer ? resolveAskAnswer(openAsk, askAnswer) : null;
  if (routerOn && body.answer != null && !answered) {
    log.info("chat ask answer ignored", {
      turnId,
      reason: !askAnswer ? "malformed" : !openAsk ? "no open panel" : "does not fit the panel",
    });
  }
  // A skill the creator already chose: a chip, a card button, a Try again, or a panel option that runs one.
  const armedFromAnswer = answered?.kind === "intent" && answered.intent.kind === "run" ? answered.intent : null;
  const armed: GeneratorRoute | null =
    rawSkill && isGeneratorRoute(rawSkill)
      ? rawSkill
      : (armedFromAnswer?.skill ?? (answered?.kind === "topic" ? answered.skill : null));
  const link = routerOn ? videoLinkIn(rawAsk) : null;
  const cards = routerOn ? cardsOnScreen(pathMessages) : [];
  const lastUserText = routerOn ? ([...priorTurns].reverse().find((t) => t.role === "user")?.text ?? null) : null;
  // Started here, before the question is written, so the call overlaps (7) (plan decision 11). Skipped when the turn
  // is already decided: a words-only resume, or an answer that names its own action. It never rejects: routeTurn
  // returns a null route on failure, and a throw (sync or async) is caught here the same way.
  const skipRouter =
    !routerOn ||
    deliveredSkills.length > 0 ||
    answered?.kind === "model" ||
    answered?.kind === "intent" ||
    answered?.kind === "topic";
  const routerPromise: Promise<{ route: Route | null; ms: number; error?: string }> = skipRouter
    ? Promise.resolve({ route: null, ms: 0 })
    : (async () =>
        routeTurn({
          message: rawAsk,
          armed,
          link: link ? { platform: link.platform } : null,
          recent: priorTurns
            .filter((t) => t.text.trim())
            .slice(-4)
            .map((t) => ({ role: t.role, text: t.text })),
          summary: chatWindow?.summary ?? null,
          cards,
        }))().catch((err: unknown) => ({ route: null, ms: 0, error: err instanceof Error ? err.message : String(err) }));
  // CHAT_LIBRARY_PREFETCH (Task 15): the library search starts here too, beside the router, for the turn it sends to
  // chat (read at (8a-0d3)). Not when the turn is already decided (`skipRouter`), a skill was already chosen, or on a
  // resume. The creator's words and their niche; a short follow-up adds the previous ask. It never rejects, and a run,
  // a panel or a field leaves it unread.
  const prefetchPromise =
    !skipRouter && !armed && !resumeOf && isCorpusChatToolEnabled() && isChatLibraryPrefetchEnabled()
      ? startLibraryPrefetch(prefetchQuery({ ask: rawAsk, previousAsk: lastUserText, niche: creatorNiche(profileRow) }), platform)
      : null;
  // The question row keeps the answer it carries, so the panel shows as answered and is never resolved twice.
  const answerRider = askAnswer && openAsk && answered ? { answer: askAnswer } : {};

  // ── (7) Persist the USER turn first (mirrors grounded-chat route ordering) ──
  // Persona-grounded → persist as a `persona-chat-turn` block (the sub-thread, D-03);
  // open chat → the existing `markdown` block. Both round-trip loadMessages validation.
  // Meet-ephemeral (no thread) → nothing to persist. A resume writes none: its ask is already the
  // cut-off turn's, in the thread, and the thread already has its title.
  // The question row also keeps the turn's progress (spec 2026-12-07 §3.3b): a reload mid-run reads it.
  // A resume stores no question, so its steps are live only.
  let question: MessageRow | null = null;
  if (openThread && !resumeOf) {
    if (replacePlan) {
      // A new version's question names the version it replaces, at an id derived from the turn (a request
      // handled twice writes one row). Answered in place, or a retried replacement: its question is stored.
      // The thread already has its title.
      if (replacePlan.kind === "new") {
        const { row } = await insertMessageOnce(
          deriveRowId(turnId, "user"),
          openThread.id,
          "user",
          [{ type: "markdown", props: { text: rawAsk, replaces, ...chipRider(rawSkill, rawAnchor, rawCards), ...answerRider } }],
          kcStamp().kcGenVersion,
        );
        // The run is kept on its question (spec 2026-12-07 §4): a request handled twice gets no row back from
        // the insert, so it reads the one already there.
        question = row ?? (await findMessage(deriveRowId(turnId, "user")));
      } else if ("userRowId" in replacePlan) {
        // Answered in place, or a retried replacement: the run is kept on the stored question.
        question = await findMessage(replacePlan.userRowId);
      }
    } else {
      const userBlock = personaGrounding
        ? { type: "persona-chat-turn", props: { archetype: personaGrounding.archetype, role: "user", text: rawAsk } }
        : { type: "markdown", props: { text: rawAsk, ...chipRider(rawSkill, rawAnchor, rawCards), ...answerRider } };
      // Not stored again when it is already the thread's last message (a Retry of a failed run). A chip's
      // question carries the chip (final review 2026-12-08), so a Try again of it can re-run it as asked.
      question = await insertUserTurnUnlessRepeat(openThread.id, userBlock, kcStamp().kcGenVersion);
      // First typed question titles the thread (write-once; best-effort).
      await setThreadTitleIfEmpty(user.id, openThread.id, rawAsk);
    }
  }

  // ── (8) SSE stream: emit meta → run pipeline → emit tokens → persist assistant turn ──
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          /* stream cancelled — drop frame */
        }
      };

      // ── Turn durability (spec §4.2, §4.3) ──
      // `control` knows why the turn is ending early, if it is (Stop, the soft deadline, an unreadable
      // Stop flag); `record` holds what the turn streamed, which every exit but done saves.
      const control = new TurnControl({ userId: user.id, turnId });
      // The soft deadline counts from here, inside the route's 300 s maxDuration.
      control.startDeadline();
      // A resume's cut-off row must list what its own cut-off turn delivered too, or resuming the
      // resume would bind (and charge for) those skills again.
      const record = new TurnRecord({ inheritedSkills: deliveredSkills });

      // A disconnect reads the Stop flag (up to 1 s). The read is kept so every exit can wait for its
      // answer before asking `control.reason()`: a Stop must never be taken for the creator leaving.
      let disconnect: Promise<void> | null = null;
      const noteDisconnect = () => {
        disconnect ??= control
          .onDisconnect()
          .catch((err) => log.error("chat turn: reading the stop flag failed", { turnId, error: String(err) }));
      };
      if (request.signal.aborted) noteDisconnect();
      else request.signal.addEventListener("abort", noteDisconnect, { once: true });
      /** Why the turn ended early, once a pending disconnect has been read. Null: it did not. */
      const reasonSettled = async () => {
        if (disconnect) await disconnect;
        return control.reason();
      };
      /** Resolves the moment the turn ends early (Stop, the deadline, an unreadable flag). Never rejects. */
      const endedEarly = new Promise<typeof ENDED_EARLY>((resolve) => {
        if (control.signal.aborted) resolve(ENDED_EARLY);
        else control.signal.addEventListener("abort", () => resolve(ENDED_EARLY), { once: true });
      });
      /**
       * A frame from the loop goes out only while the turn is live. Once it ended early the record stops
       * too, so what the creator saw and what is saved end at the same moment, and a loop still working
       * after the end (a run that was out) reaches no one.
       *
       * Through the turn's recorder (spec 2026-12-07 §3.3): stage, evidence, source and dispatch frames,
       * the chat's own step frames, the blocks (a lookup's `web-sources` names its pages; a composed card
       * vouches for its card step) and a dispatched skill's end (`onSkillEnd`) also become the turn's
       * steps (`run-step` frames), kept on the question row. The same gate holds for them: after Stop or
       * the deadline no step is sent, derived or kept. The route's own frames after the end (the cut-off
       * `error`) go out with plain `send`, never through the recorder: an `error` there would cross the
       * last step of a run whose answer is already stored.
       */
      const recorder = createRunRecorder({
        skill: "chat",
        send,
        live: () => control.reason() === null,
        persist: questionRunWriter(question),
        // On the question from its first write: a reloaded tab stops the turn with it (live sample D2).
        turnId,
      });
      const fromLoop = recorder.send;

      /**
       * Every exit but done: saves what streamed, at the turn's derived ids. Stop → `stopped`, no
       * frame (the creator's screen already says "Stopped"). Anything else (the deadline, an
       * unreadable flag, an error: null) → logged with the turnId, `cut-off`, then the plain line.
       * A failed save is logged, never thrown.
       */
      const endEarly = async (why: ReturnType<TurnControl["reason"]>, err?: unknown) => {
        const exit = why === "stop" ? "stopped" : "cut-off";
        if (exit === "cut-off") {
          log.error("chat turn cut off", { turnId, reason: why ?? "error", ...(err !== undefined ? { error: String(err) } : {}) });
        }
        // True once every row, the status row last, is held: only then is there a turn to resume.
        let saved = false;
        if (openThread) {
          try {
            const rows = record.rowsFor(exit, turnId);
            // The turn's steps ride its last saved row (the status row), the ones still working crossed.
            const steps = recorder.close();
            for (const [i, row] of rows.entries()) {
              await insertMessageOnce(row.id, openThread.id, "assistant", row.blocks, kcStamp().kcGenVersion, i === rows.length - 1 ? steps : undefined);
            }
            saved = true;
          } catch (saveErr) {
            log.error("chat turn: saving the turn's end failed", { turnId, exit, error: String(saveErr) });
          }
        }
        if (exit === "cut-off") send("error", { message: CUT_OFF_MESSAGE, ...(saved ? { resumable: true } : {}) });
      };

      // The whole turn runs under keepAlive: a creator who leaves without Stop still gets it finished
      // and saved (spec §2 rule 3), while `send` drops the frames nobody is reading.
      const work = (async () => {
        // ── (8a) Chat-as-agent — single STREAMING agent loop (default-off flag) ──
        // Open chat only (persona/meet excluded — a viewer reacts in-voice, it does not orchestrate).
        // ONE streaming completion: the model streams its answer directly (token frames) and pauses only
        // to call a tool — a content skill (its cards stream as `block` events) or `search_corpus`
        // (grounding). No pre-flight, no discarded answer (the old runSkillDispatch + runChatPipeline
        // double-call). Flag OFF or persona → the unchanged runChatPipeline path below.
        let dispatched = false;
        try {
          // meta frame LEADS the stream — Plan 05-03 gates the one-time nudge on this (D-08)
          send("meta", { coldStart, turnId });

          if (agentPath) {
            dispatched = true;

            // ── (8a-0) Stage B (B3): the predispatch frame — fills the router's ~4.8s dead zone ──
            // Emitted BEFORE the loop starts, from what is already known:
            //   · a declared skill (chip/CTA) is CERTAIN — the creator pressed it and round 1 is
            //     pinned to it, so the client seeds the full capsule immediately;
            //   · a typed ask gets the cheap heuristic guess, streamed as a HINT (certain:false) the
            //     client renders next to the thinking dots — the real `dispatch` frame, which still
            //     fires only after the gate admits the run, confirms or replaces it.
            // Sealed visitors bind no generators, so neither claim would be honest — no frame.
            //
            // CHAT_ROUTER (spec §3): the router's decision replaces the hint, the pins and the count hint below. A run
            // it decided is certain (the loop makes it before round 1); nothing else gets a frame.
            let routedInput: ChatAgentStreamInput["routed"];
            // A routed run whose message also asks a question (`alsoAnswer`): the closing round's text is that
            // question's answer, drawn under the cards. Marked on the predispatch frame (the live turn), on the
            // stored text (done) and on what an early end saves. Only ever set under CHAT_ROUTER.
            let sideAnswer = false;
            // The router sent this turn to chat (no run, panel or field): the library prefetch may seed it (8a-0d3).
            let chatDecided = false;
            let loopPriorTurns = priorTurns;
            if (routerOn) {
              const routed = await routerPromise;
              // The Stop watch starts with the loop, after this: a Stop pressed during the router's wait is read
              // here, so a routed run never starts on a turn the creator already stopped.
              await control.checkpoint();
              const stoppedEarly = await reasonSettled();
              if (stoppedEarly) {
                await endEarly(stoppedEarly);
                return;
              }
              const guess = guessSkill(rawAsk);
              const fallbackGuess = guess && isGeneratorRoute(guess) ? guess : null;
              const decision: Decision =
                deliveredSkills.length > 0 ||
                answered?.kind === "model" ||
                (answered?.kind === "intent" && answered.intent.kind === "chat")
                  ? { kind: "chat" }
                  : answered?.kind === "topic"
                      ? { kind: "run", skill: answered.skill, args: { topic: answered.topic }, alsoAnswer: false }
                      : decideRoute({
                          route: routed.route,
                          armed,
                          armedAnchor: armedFromAnswer?.anchor ?? rawAnchor,
                          armedCards: armedFromAnswer?.cards ?? rawCards,
                          rawAsk,
                          cards,
                          link: link?.canonicalUrl ?? null,
                          niche: creatorNiche(profileRow) ?? null,
                          lastUserText,
                          fallbackGuess,
                        });
              // A panel option's own topic and count win over the router's re-read: the creator picked exactly that.
              let finalDecision: Decision =
                armedFromAnswer && decision.kind === "run"
                  ? {
                      ...decision,
                      args: {
                        ...decision.args,
                        topic: armedFromAnswer.topic || decision.args.topic,
                        ...(armedFromAnswer.count ? { count: armedFromAnswer.count } : {}),
                      },
                    }
                  : decision;
              if (finalDecision.kind === "ask") {
                // The panel's words come from code (decide.ts), but its block is schema-checked: a label that comes
                // out empty (a blank niche) throws. The turn then answers in words rather than breaking.
                try {
                  routedInput = { kind: "ask", block: routerPanelBlock(newAskId(), finalDecision.panel) };
                } catch (err) {
                  log.error("chat route panel failed", { turnId, error: String(err) });
                  finalDecision = { kind: "chat" };
                }
              } else if (finalDecision.kind === "run") {
                routedInput = {
                  kind: "run",
                  skill: finalDecision.skill,
                  args: routedRunArgs(finalDecision.args),
                  alsoAnswer: finalDecision.alsoAnswer,
                };
                sideAnswer = finalDecision.alsoAnswer;
                if (sideAnswer) record.markSideAnswer();
              } else if (finalDecision.kind === "field") {
                routedInput = {
                  kind: "field",
                  action: finalDecision.action,
                  ...(finalDecision.prefill ? { prefill: finalDecision.prefill } : {}),
                };
              }
              log.info("chat route", {
                turnId,
                route: routed.route?.route ?? null,
                confidence: routed.route?.confidence ?? null,
                ms: routed.ms,
                error: routed.error,
                decision: finalDecision.kind,
                skill:
                  finalDecision.kind === "run"
                    ? finalDecision.skill
                    : finalDecision.kind === "field"
                      ? finalDecision.action
                      : null,
                // The router failed and an unmistakable ask ran anyway (certain-ask.ts): counted in production logs.
                ...(finalDecision.kind === "run" && finalDecision.fallback ? { fallback: finalDecision.fallback } : {}),
              });
              if (finalDecision.kind === "run") {
                send("predispatch", { skill: finalDecision.skill, certain: true, ...(sideAnswer ? { sideAnswer: true } : {}) });
              }
              chatDecided = finalDecision.kind === "chat";
              // The creator's answer to the model's own panel: priorTurns were read before this message was written,
              // so the panel replays unanswered ("did not answer"). The copy carries the answer the model asked for.
              const toolCallId = openAsk?.props.toolCallId;
              if (answered?.kind === "model" && toolCallId) {
                const { summary } = answered;
                // Open chat's turns (routerOn implies the agent path, never persona).
                loopPriorTurns = (priorTurns as ChatAgentPriorTurn[]).map((t) =>
                  t.role === "assistant" && t.askUser?.toolCallId === toolCallId
                    ? { ...t, askUser: { ...t.askUser, answer: summary } }
                    : t,
                );
              }
            } else if (ONE_BRAIN && !sealed) {
              if (rawSkill && ["ideas", "hooks", "script"].includes(rawSkill)) {
                send("predispatch", { skill: rawSkill, certain: true });
              } else if (!rawSkill && !resumeOf) {
                // `detectGuessPin`, NOT the raw `guessSkill` this read until 2026-08-16. The narrowing
                // it adds is measured, and it exists for exactly one sentence — "Yes, run the simulate
                // tool on that hook" — which names another tool as the ACTION while still containing
                // an artefact noun. The pin at (8a-0c) stands down on it; this frame did not, so the
                // creator was told "Looks like a hooks run…" for the whole 4–5s wait after asking for
                // the SIM. `certain:false` marks it as a hint, but a wrong hint is worse here than the
                // default "Thinking…" — the frame's only job is to make the wait legible.
                const guess = detectGuessPin(rawAsk);
                if (guess) send("predispatch", { skill: guess, certain: false });
              }
            }
            // ── (8a-0b) THE REPEAT-ASK PIN (2026-08-10, flagged OFF) ──────────────────────────
            // Only for a TYPED ask — a chip already declares its own skill and wins below. See
            // repeat-ask.ts for why the trigger is three conditions rather than the obvious two:
            // the pre-router's single measured harmful guess ("Yes, run the simulate tool on that
            // hook") lives in a thread that necessarily HAS a prior hooks run, so "guessed + ran it
            // before" would have turned the one known false alarm into a forced billed wrong run.
            // None of the three pins applies to a resume: its ask is the cut-off turn's, and a pin would
            // force the very run the resume exists to skip.
            const repeatAskSkill =
              !routerOn && isRepeatAskPinEnabled() && !rawSkill && !resumeOf && !sealed
                ? detectRepeatAsk(rawAsk, priorTurns)
                : null;

            // ── (8a-0c) THE GUESS PIN (2026-08-12, flagged OFF) ───────────────────────────────
            // The broader structural fix for the same family of defect, measured over 183 real
            // generations: a product- or format-shaped SUBJECT dispatches 7/31 (23%) against 30/30
            // for a scenario subject. Same scoping as the repeat-ask pin above (typed asks only,
            // never a sealed visitor), and strictly broader than it — every repeat ask is also a
            // guess fire — so the two compose by subsumption rather than by precedence. See
            // guess-pin.ts for why the trigger is the guess and not the observed non-dispatch.
            const guessPinSkill =
              !routerOn && isGuessPinEnabled() && !rawSkill && !resumeOf && !sealed ? detectGuessPin(rawAsk) : null;

            // Grounding (niche/audience/platform) rides the fenced user message, exactly as
            // runChatPipeline builds it (assembleBundle → <<<USER_CONTENT>>>). Prior turns go to the loop
            // as real role messages (natural turn structure for the agent), not folded into the anchor.
            //
            // modeLabel — NOT cosmetic. The bundle header lands in the USER message, and the bare word
            // "chat" reads to the model as the chat slice's own stance ("chat mode is conversational,
            // NOT a generation surface", with over-generating named as a failure mode). That sentence is
            // right for the pure-chat path below and exactly wrong here, where the generators are bound
            // and the loop's directive says to dispatch eagerly: the model read the label, obeyed it, and
            // answered "give me hooks for X" in prose while holding generate_hooks unused. Measured on the
            // shipped prompts, 4 seeds: 0/4 dispatches with "chat", 4/4 with any other label. `mode` stays
            // "chat" — it is the MODE_ROLES selector, so the grounding content is unchanged.
            // ── (8a-0d) THE COUNT HINT (2026-08-12, DEFAULT-ON since #480) ───────────────────
            // Measured over 32 unpinned runs on both failing subject shapes: a count in the ask takes
            // dispatch 2/12 → 16/20 and PUSHBACKS 9 → 0. It forces nothing — the model still decides —
            // so unlike the pin above it carries no wrong-run exposure at all. BUNDLE ONLY:
            // `currentAsk` below stays the creator's real message, because it feeds the conversation
            // digest and the app must never quote back words the creator did not type.
            // Under the router no generator is offered, so there is no dispatch to nudge: the bundle carries the
            // creator's words, or, when they tapped "Just answer" on a panel, the question that panel was about.
            const countHinted = routerOn
              ? answered?.kind === "intent" && answered.intent.kind === "chat"
                ? answered.intent.ask
                : rawAsk
              : isCountHintEnabled() && !sealed
                ? addCountHint(rawAsk)
                : rawAsk;

            // ── (8a-0d2) THE COMPARE HINT (2026-08-13) ───────────────────────────────────────
            // The composed-card directive fires on "when the answer has structure", and a comparison
            // ask never says so. Measured clean (isolated threads), same three asks, n=18 per arm:
            // 1/18 · 5.6% unchanged → 15/18 · 83.3% with the cue, uniform at 5/6 across all three.
            // The `comparison` recipe was never the blocker — it renders and needs no corpus proof;
            // the model was answering in markdown prose, which the directive already forbids in
            // words it demonstrably ignores.
            //
            // SCOPED TO COMPOSED CARDS: with the flag off there is no `emit_card` to reach, so
            // rewriting the ask would steer nothing. Forces no tool call — same "no wrong-run
            // exposure" argument as the count hint. BUNDLE ONLY, for the same reason.
            const bundleAsk =
              isComposedCardsEnabled() && isCompareHintEnabled() && !sealed
                ? addCompareHint(countHinted)
                : countHinted;

            // ── (8a-0d3) THE LIBRARY PREFETCH (CHAT_LIBRARY_PREFETCH, Task 15) ─────────────────
            // A turn the router sent to chat takes the search started beside the router, if it is back within a second
            // of the decision (it usually is: it started ~1.5 s earlier). Late, failed or empty: today's path, never
            // slower than a second more. A comparison (the compare hint fired) keeps today's search and card path, the
            // case the card was measured for. Logged once, with no ask text.
            let prefetched: PrefetchedSearch | undefined;
            if (prefetchPromise && chatDecided) {
              const compare = bundleAsk !== countHinted;
              const waited = compare ? null : await waitForPrefetch(prefetchPromise, PREFETCH_WAIT_MS);
              const hit = waited?.hit ?? null;
              const record = hit?.search.record ?? null;
              const reason = compare
                ? "compare"
                : waited?.late
                  ? "late"
                  : !record || record.error
                    ? "failed"
                    : record.rows === 0
                      ? "empty"
                      : null;
              if (!reason && hit) {
                prefetched = {
                  args: { query: hit.query },
                  ask: sourcesAsk(rawAsk),
                  content: hit.search.content,
                  citable: hit.search.citable,
                  record: hit.search.record,
                };
              }
              log.info("chat prefetch", {
                turnId,
                used: !!prefetched,
                ...(reason ? { reason } : {}),
                searchMs: hit?.searchMs ?? null,
                waitedMs: waited?.waitedMs ?? 0,
                rows: record?.rows ?? null,
                warrant: record?.warrant ?? null,
              });
            }

            // ── (8a-0e) THE PROSE-CALL PIN (2026-08-13, flagged OFF) ──────────────────────────
            // The count above closed the DISPOSITION half of the dispatch defect. What is left is the
            // model deciding to run and failing to EXPRESS the call, emitting it as creator-visible
            // text — `generate_hooks(topic="…", count=5)`. Once in 45 runs before the count; 6 of 26
            // after, because the defect that masked it is gone.
            //
            // Same scoping as the two pins above (typed asks only, never a sealed visitor). This is
            // only the TARGET — the loop fires it just for a round that produced no tool call while
            // writing one, which is why it never fires on a turn that dispatched (0 of 8 over 107
            // runs). 🔴 The guess, NOT the name the model wrote: 3 of the 8 fires named the wrong
            // tool. See prose-call.ts.
            const proseCallPinSkill =
              !routerOn && isProseCallPinEnabled() && !rawSkill && !resumeOf && !sealed ? guessSkill(rawAsk) : null;

            // ── (8a-0f) THE SELECTED AUDIENCE, in the chat's own bundle ───────────────────────
            // `activeAudience` (5a) reached the generators through `context` below, but the bundle
            // the chat model itself reads carried no audience at all: a reply in words ignored the
            // audience picked in the field. These are the two lines the generators fold into their
            // own bundles (hooks-runner.ts), worded "Answer for…" as the plain chat runner words it
            // (chat-runner.ts), not "Generate for…": the audience line and the creator steer, fenced by the
            // assembler as overrides. General or no audience → both undefined → no `overrides` key,
            // so the bundle is byte-identical to before.
            const audienceOverride =
              activeAudience && !activeAudience.is_general
                ? `Answer for this audience — ${buildAudienceGroundingLine(activeAudience, platform, profileRow).line}`
                : undefined;
            const { creatorSteer } = applyCreatorPersona(profileRow, activeAudience);
            const audienceOverrides = [audienceOverride, creatorSteer].filter(Boolean).join("\n") || undefined;

            const userMessage = assembleBundle(
              {
                ask: bundleAsk,
                platform,
                mode: "chat",
                modeLabel: "copilot",
                ...(audienceOverrides ? { overrides: audienceOverrides } : {}),
              },
              profileRow,
            );
            // The latest run write (`persistRun`; the loop runs one run at a time): a turn that ends early
            // waits for it, so a run being saved at that moment is listed as delivered and not offered
            // again by Retry the rest.
            let runWrite: Promise<void> = Promise.resolve();
            // The last run row this turn wrote: a turn that writes no text row keeps its steps there.
            let lastRunRow: MessageRow | null = null;
            const loop = runChatAgentStream(
              {
                // A resume adds the app's note after the bundle (see RESUME_NOTE).
                ask: resumeOf ? `${userMessage}${RESUME_NOTE}` : userMessage,
                systemPrompt: KC_CHAT_SYSTEM_PROMPT,
                priorTurns: loopPriorTurns,
                // The rolling summary (§4.4): one app note after the system message, when the chat has one.
                ...(chatWindow?.summary ? { threadSummary: chatWindow.summary } : {}),
                // The creator's own words this turn, for the conversation digest ONLY. `priorTurns`
                // is loaded at (6) and this message is persisted at (7), so the digest handed to a
                // generator was missing the turn being answered — "…but keep them under 30s" never
                // reached it, and on a thread's first generating turn the digest was empty. `ask`
                // above cannot serve: it is the assembled bundle, not the message.
                currentAsk: rawAsk,
                // The tapped chip's declared generator (see (2c)); undefined for every typed message.
                // …OR, failing that, a REPEAT ASK: the creator typing a request this thread has
                // already run, which is the shape that makes the model claim work it did not do
                // ("Here are 5 hooks for 'morning focus'…" with no dispatch and no cards, measured
                // live). `forceSkill` is the right seam because it is already exactly this — a
                // round-1 tool_choice pin, gated and billed like any other run — and because the
                // fix has to be structural: the directive already forbids the claim in the
                // strongest words available and is ignored, since the transcript showing the pack
                // is stronger precedent than any instruction. Never overrides a real chip.
                ...(!routerOn && rawSkill
                  ? { forceSkill: rawSkill }
                  : repeatAskSkill
                    ? { forceSkill: repeatAskSkill }
                    : guessPinSkill
                      ? { forceSkill: guessPinSkill }
                      : {}),
                // The prose-call pin (8a-0e). Deliberately NOT part of the chain above: those all pin
                // round 1 up front, this one arms a LATER round and only if the model writes a call
                // instead of making one. The loop ignores it whenever a `forceSkill` above won.
                ...(proseCallPinSkill ? { proseCallPin: proseCallPinSkill } : {}),
                // Stage B data riders (see (2d)) — round-1 pinned call only, inside the loop.
                ...(!routerOn && rawAnchor ? { forceAnchor: rawAnchor } : {}),
                ...(!routerOn && rawCards ? { forceCards: rawCards } : {}),
                // CHAT_ROUTER: the loop offers the model no generator and makes the router's decision itself, before
                // round 1. The pins and riders above are folded into `routed` (its args carry the anchor and pack).
                ...(routerOn
                  ? { routerMode: true, ...(routedInput ? { routed: routedInput } : {}), ...(prefetched ? { prefetched } : {}) }
                  : {}),
                // CHAT_APIFY_TOOLS (Part 2 §5): read_video, find_videos, read_creator. Never for a sealed visitor; the loop
                // also refuses them on any turn its artefact guard covers. Off: no tool, no directive line.
                liveTools: isChatApifyToolsEnabled() && !sealed,
                // Stage B (B2): bind the `cards` slot on the generator schemas (flag-gated).
                cardsSlot: ONE_BRAIN,
                grounding: isCorpusChatToolEnabled(),
                // Phase 2: let the model answer in composed cards (flag-gated, default off).
                composedCards: isComposedCardsEnabled(),
                context: {
                  platform,
                  profileRow,
                  audience: activeAudience,
                  // Real skill phase boundaries → the client's progress spine (mirrors skill routes).
                  onStage: (name, status) => fromLoop("stage", { name, status }),
                  // …and the artifacts those phases touched. An agent-dispatched hooks run IS the
                  // hooks pipeline, so its wait shows the same proven outliers the skill route's does.
                  onEvidence: (evidence) => fromLoop("evidence", evidence),
                  // One proven video per run (owner 2026-12-07): a script or hooks run on a carried
                  // line stays on the video that line was built on, read from this thread's cards.
                  anchorSourceId: (anchor) => sourceIdForAnchor(hydratedMessages, anchor),
                  // The run's source, through `fromLoop` like every loop frame: never after Stop.
                  onSource: (proof) => fromLoop("source", proof),
                  // The find step's pictures (the videos the pick compared): the recorder only, behind the
                  // turn's gate, never an evidence frame.
                  onFind: (find) => recorder.found(find),
                },
                // The record sees every frame, so an early exit saves what the creator saw. Nothing is
                // recorded or sent once the turn has ended early (`fromLoop`): an unbound turn can still
                // flush held text after a Stop the creator never saw, and a search or run that was out
                // at Stop still returns its cards.
                onToken: (delta) => {
                  if (control.reason() !== null) return;
                  record.text(delta);
                  send("token", { delta });
                },
                onBlock: (block) => {
                  if (control.reason() !== null) return;
                  record.block(block);
                  // Through the recorder: a `web-sources` block becomes the lookup's "Read these pages", a
                  // composed card vouches for the card step that ends next.
                  fromLoop("block", { block });
                },
                // The run-capsule seam: the moment the agent commits to a skill, tell the client WHICH
                // (display key), so the spine labels itself + seeds that skill's stage plan before the
                // first stage event. One frame, additive — old clients simply ignore the event.
                onDispatch: (skill) => fromLoop("dispatch", { skill }),
                // What the chat is doing while it works (step progress §4.1): live, and through the recorder
                // (`fromLoop`) also the turn's checkpoints (spec 2026-12-07 §3.3).
                onStep: (frame) => fromLoop("step", frame),
                // A dispatched skill's end: the read's one checkpoint closes; a run that made nothing gets the
                // cross where it stopped (spec 2026-12-07 §3.3a.3, §3.3a.4).
                onSkillEnd: (skill, ok) => recorder.skillEnd(skill, ok),
                // A streaming turn cannot answer 402, so the refusal body rides its own frame and the
                // client raises the same paywall dialog every other refused skill raises.
                onCreditWall: (quota) => fromLoop("credit-wall", { quota }),
                // Phase 5: revise_remix's free-tool side channel. Fires only after a successful
                // write, so the client's refetch signal never fires on a no-op or a failed revise.
                onRevised: (r) => fromLoop("revised", r),
              },
              {
                // THE TRIAL WALL, on chat's back door. A plain chat turn is metered by `chatGate` (spec
                // 2026-12-08 rule 1), and an anonymous /go visitor's turn is not gated at all — but the skills
                // the agent can dispatch are paid actions: ideas, hooks and scripts each pass their own
                // creditGate and their own 402. An anonymous /go visitor is entitled to ONE free Test and
                // nothing else, so the paid tools are not even BOUND for them: the agent answers in words
                // instead of running an engine. Filtering the registry is the whole fix because `deps.skills`
                // drives both what the model is offered and what the loop will execute.
                //
                // A resume after cards landed finishes in WORDS (owner ruling 2026-12-07, spec §4.5): it
                // binds no paid skill at all, not just the delivered ones. Withholding only those let a
                // live resume of a hooks turn run ideas instead, charge for it and call them "fresh hooks".
                // A cut-off before any card binds as a normal turn, like a retry.
                ...(sealed || deliveredSkills.length > 0 ? { skills: FREE_SKILL_TOOLS } : {}),
                // The model, seed and stream the loop would resolve itself, passed as ESM imports
                // (chat-model.ts) so a route test can fake the Qwen client at the boundary. A sealed
                // visitor binds no generator, which is exactly the loop's `unbound`.
                model: chatModel(sealed),
                seed: replacePlan ? freshSeed() : CHAT_SEED,
                streamComplete: qwenStreamComplete,
                // The SAME fact, stated to the loop rather than left to be inferred from the line
                // above. The artefact guard used to arm itself from "no generators are bound", which
                // is only true while FREE_SKILL_TOOLS happens to be empty — and it is DERIVED from
                // `billable`, so one non-billable skill (exactly what a free tier is) would flip it
                // non-empty and silently switch the guard off for every anonymous visitor. Binding
                // and guarding now read the same predicate, on adjacent lines, so they cannot drift.
                sealedVisitor: sealed,
                // …stated, so that a paying creator's words-only resume reads to the loop as "already ran",
                // never as an unpaid visitor; and which skills landed, so a call to one of those hears it
                // already ran while a call to any other paid skill hears to send a new message.
                generatorsWithheld: deliveredSkills.length > 0,
                deliveredSkills,
                // THE TILL, for everyone else. Until this was wired the sentence above ended "…an engine
                // this route would neither gate nor bill" — and that was literally true for every signed-in
                // customer too: an agent-dispatched ideas/hooks/script run hit the paid engine with no
                // admission check and left no ledger row, while the identical pack cost credits when run
                // from the skill pill. Same price, same helpers, same refusal copy as the dedicated routes,
                // so the two doors into the engine cannot drift apart.
                billing: skillBilling(supabase, user),
                // Phase 5: the write seam for the FREE revise_remix tool — the service client (bypasses
                // RLS, same client `getBlueprint`/`updateVariantScript` already expect) + the resolved
                // user id, mirroring how `getBlueprint` is called on the dedicated blueprint route.
                remix: { service: createServiceClient(), userId: user.id },
                // Turn durability (spec §4.2, §4.4): the turn's Stop, read at every round boundary after
                // the first and when a run returns (and watched below), cutting the model's stream mid-token.
                signal: control.signal,
                checkpoint: () => control.checkpoint(),
                // Spec §4.3: a skill run's row is written the moment the run returns, before its bill
                // and before its cards stream (write → bill → deliver). A failed write throws out of
                // the loop, unbilled, and the turn ends cut off.
                persistRun: async (run, n) => {
                  if (!openThread) return;
                  // The turn already ended early and its rows are saved: a run returning now is not
                  // written, and the throw keeps it unbilled and unshown.
                  if (control.reason() !== null) throw new Error("chat turn already ended: run not written");
                  runWrite = (async () => {
                    // Stage A (F-3): stamp the run like every dedicated skill route does. The
                    // chat door was the one unstamped path — a reloaded turn lost its skill +
                    // audience and the intro fell back to the renderer's literal 'General'.
                    const stamped = run.skillKey
                      ? [runHeaderBlock({ skill: run.skillKey, audienceLabel: activeAudience?.name, platform }), ...run.blocks]
                      : run.blocks;
                    const { row } = await insertMessageOnce(deriveRowId(turnId, `run:${n}`), openThread.id, "assistant", stamped, kcStamp().kcGenVersion);
                    if (row) lastRunRow = row;
                    // Only once the row is held, and the loop's own array: the record matches these
                    // blocks by identity when they stream, so they are not saved a second time.
                    record.runPersisted(run.blocks, run.skillKey);
                  })();
                  await runWrite;
                },
              }
            );
            // An early end leaves the loop running (a run still out): what it does afterwards is
            // discarded, and its late failure is nobody's.
            loop.catch(() => {});
            // The flag is watched while the loop works, so a Stop is seen even when the loop is blocked
            // in a run and the platform never reports the disconnect.
            control.watch();
            const agentResult = await Promise.race([loop, endedEarly]);
            // The loop has returned, or the turn ended: nothing is left for the deadline to cut or for
            // the watch to read. Stopping both here keeps a finished turn from being marked cut off
            // while the exit is decided.
            control.dispose();

            // Ended early while the loop was still working (a run, a held round): the turn is saved now,
            // as what streamed, not when the loop gets round to returning (spec §4.2; a minute later,
            // under any newer question, or never if the run outlives the function).
            if (agentResult === ENDED_EARLY) {
              await runWrite.catch(() => {});
              await endEarly(await reasonSettled());
              return;
            }

            // One line per turn that called emit_card (Task 17): calls, how many showed a card, and each failure's
            // class code (the loop's `kind`). Codes only: no error text, no model text, no user text.
            const cardCalls = agentResult.toolCalls.filter((t) => t.name === "emit_card");
            if (cardCalls.length > 0) {
              log.info("chat card", {
                turnId,
                calls: cardCalls.length,
                shown: cardCalls.filter((t) => t.ran).length,
                failures: cardCalls.flatMap((t) => (t.kind ? [t.kind] : [])),
              });
            }

            // The runners' REAL warnings (Stage A) — the loop used to hardcode `[]`, so a
            // degraded chat-dispatched run (grounding failed, a card dropped, an anchor not
            // honored) was indistinguishable from a clean one. Same SSE event the dedicated
            // routes emit; live-only, like theirs.
            const runWarnings = agentResult.skillRuns.flatMap((run) => run.warnings);
            if (runWarnings.length > 0) {
              send("warning", { warnings: runWarnings });
            }

            // A Stop seen at a round boundary, the deadline, or an unreadable flag ends the loop
            // normally: the turn is saved as what streamed, not as the loop's assembled answer.
            const why = await reasonSettled();
            if (why) {
              await endEarly(why);
              return;
            }

            // Persist (done): the skill runs' rows are already written, at delivery (`persistRun`
            // above). Then the turn's UI blocks, then the assistant text, each at its derived id. A
            // turn that ran a skill marks the text origin:"chat-agent" so the thread reloads as ONE
            // ordered stream in the chat view (rehydrate-thread.ts); a pure-chat turn persists plain
            // markdown → byte-identical to the old open-chat reload. Every block is re-validated at
            // the write boundary (D-14).
            if (openThread) {
              const text = agentResult.text.trim();
              // A prefetched answer's Sources (Task 15): drawn under the words, so stored after them, in a row of their own.
              const afterText = agentResult.afterText ?? [];
              // The turn's steps ride its last row: the text when there is one, else the blocks row, else
              // the last run row (written before the turn's last steps, so they are attached to it now).
              const answer = recorder.forAnswer();
              // UI affordance blocks (an input-request field from request_link) — persisted so the field
              // survives the post-turn reload; without this it would render live then vanish (D-14 revalidates).
              if (agentResult.uiBlocks.length > 0) {
                await insertMessageOnce(
                  deriveRowId(turnId, "blocks"),
                  openThread.id,
                  "assistant",
                  agentResult.uiBlocks,
                  kcStamp().kcGenVersion,
                  text.length === 0 ? answer : undefined,
                );
              }
              if (text.length > 0) {
                // origin:"chat-agent" makes the thread reload as ONE ordered stream in the chat view when
                // the turn produced any blocks (skill cards OR a field), not just skill cards.
                const producedBlocks = agentResult.skillRuns.length > 0 || agentResult.uiBlocks.length > 0 || afterText.length > 0;
                const props = producedBlocks
                  ? { text, origin: "chat-agent", ...(sideAnswer ? { sideAnswer: true } : {}) }
                  : { text };
                await insertMessageOnce(
                  deriveRowId(turnId, "text"),
                  openThread.id,
                  "assistant",
                  [{ type: "markdown", props }],
                  kcStamp().kcGenVersion,
                  answer,
                );
                if (afterText.length > 0) {
                  await insertMessageOnce(deriveRowId(turnId, "sources"), openThread.id, "assistant", afterText, kcStamp().kcGenVersion);
                }
              } else if (agentResult.uiBlocks.length === 0 && answer) {
                await writeAnswerSteps(lastRunRow, answer.steps);
              }
            }
          }

          // ── (8b) Grounded open-chat / persona answer (unchanged path) ───────────
          // Runs unless a skill was dispatched above. Tokens are emitted via callback as they
          // arrive; personaGrounding (when present) makes the answer in-voice (D-03).
          if (!dispatched) {
            const { fullContent } = await runChatPipeline(
              {
                ask: rawAsk,
                platform,
                profileRow,
                priorTurns,
                audience: activeAudience,
                ...(personaGrounding ? { personaGrounding } : {}),
              },
              (delta: string) => send("token", { delta }),
            );

            // Persist assistant turn — persona-chat-turn (sub-thread, D-03) or markdown (open chat).
            // Meet-ephemeral (no thread) → the streamed answer lives only in the drawer.
            if (openThread) {
              const assistantBlock = personaGrounding
                ? {
                    type: "persona-chat-turn",
                    props: { archetype: personaGrounding.archetype, role: "assistant", text: fullContent },
                  }
                : { type: "markdown", props: { text: fullContent } };
              await insertMessage(openThread.id, "assistant", [assistantBlock], kcStamp().kcGenVersion, recorder.forAnswer());
            }
          }

          // The turn answered: its own model calls count (a dispatched skill marks its own, on billing).
          keepAlive(markDelivered("chat"));
          // Every row of the turn is stored (its runs' rows, its blocks, its words): the question's run ends
          // `done`, so a reopened wait stops here, not at the turn's first row (live sample D1). Reached only
          // on the done path; an early end (`endEarly`, `close`) has already ended it `failed`.
          recorder.end();
          send("done", {});
        } catch (err) {
          if (dispatched) {
            // A Stop that lands while the model streams surfaces here as the stream's abort.
            await endEarly(await reasonSettled(), err);
          } else {
            // (8b) keeps no record to save from; it only stops showing the provider's message.
            log.error("chat turn failed", { turnId, error: String(err) });
            // The question's run ends here (sends nothing; a no-op once an answer is stored, or with no thread).
            recorder.close();
            send("error", { message: CUT_OFF_MESSAGE });
          }
        } finally {
          control.dispose();
          request.signal.removeEventListener("abort", noteDisconnect);
          await recorder.flush();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
          // The rolling summary's fold (§5.1): after the turn's rows are written and the stream is closed,
          // still inside the keepAlive that covers `work`, and only when this turn may have taken the
          // word-for-word tail past FOLD_AT_ENTRIES. It never throws; it reads fresh rows itself.
          if (chatWindow && openThread && foldMayBeDue(chatWindow.tailLength)) {
            await foldThreadSummary(openThread.id);
          }
        }
      })();
      // Registered synchronously while the stream is constructed, so before POST's own hold is released.
      keepAlive(work);
      await work;
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}

/** Every model call and scrape this request makes lands in the usage ledger (usage-context.ts). */
export const POST = metered(handlePost);
