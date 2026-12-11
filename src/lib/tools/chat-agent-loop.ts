/**
 * chat-agent-loop.ts — the single STREAMING agent loop (the ChatGPT/Claude-native chat path).
 *
 * Replaces the flag-on two-to-three-call chat path (runSkillDispatch's discarded pre-flight →
 * runChatPipeline → its own corpus scout) with ONE streaming completion that has the skills + the
 * corpus search bound as tools. The model STREAMS its answer directly (token-by-token via onToken) and
 * only pauses to call a tool — a content skill (its cards stream via onBlock) or `search_corpus`
 * (grounding, whose rows feed back into the next streamed round). No pre-flight, no discarded answer.
 *
 * Proven viable by scripts/spike-stream-tools.ts: DashScope streams `delta.tool_calls` in fragments
 * (accumulate by index) and text token-by-token; the two never co-occur in one delta.
 *
 * Reuses: the SKILL_TOOLS registry + adapters + paid-engine leash (skill-dispatch.ts), and
 * SEARCH_CORPUS_TOOL + executeCorpusSearch (corpus-tool.ts). The streaming completion is an injectable
 * seam (`deps.streamComplete`) so the whole loop is unit-tested with a mock chunk stream, network-free.
 *
 * MONEY: a skill the agent decides to run is gated and billed HERE, through `deps.billing`, at the
 * same price its own route charges — see SkillBilling. Before that seam existed this loop called the
 * runners directly with no gate and no bill, so the identical hooks pack cost 1 credit when pressed
 * from the skill pill and 0 when asked for in chat. The pill was the only thing keeping most traffic
 * on the paid path, which made deleting the pill a pricing change. A billable skill with no seam
 * wired is REFUSED, never run for free.
 */

import {
  SKILL_TOOLS,
  withCardsSlot,
  type SkillTool,
  type SkillToolArgs,
  type SkillRunContext,
  type SkillRunOutput,
} from "@/lib/tools/skill-dispatch";
import {
  buildConversationDigest,
  isConversationDigestEnabled,
} from "@/lib/tools/conversation-digest";
import { describeRunOutput, isChatCardsOnScreenEnabled } from "@/lib/tools/on-screen";
import { SEARCH_CORPUS_TOOL, executeCorpusSearch, type ToolCallRecord } from "@/lib/grounding/corpus-tool";
import {
  EMIT_CARD_TOOL,
  ROUTER_APP_RECIPES,
  ROUTER_EMIT_CARD_TOOL,
  cardRecipes,
  handleEmitCard,
  type EmitCardFailureKind,
  type EmitCardResult,
} from "@/lib/tools/emit-card-tool";
import type { RecipeId } from "@/lib/tools/composed-card-schema";
import { REVISE_REMIX_TOOL, handleReviseRemix, type ReviseRemixDeps } from "@/lib/tools/revise-remix-tool";
import { MAX_WEB_CALLS, READ_PAGE_TOOL, WEB_SEARCH_TOOL, WEB_TOOL_NAMES, runWebTool, type WebRunner, type WebToolName } from "@/lib/tools/web-tool";
import { FIND_VIDEOS_TOOL, LIVE_TOOL_NAMES, READ_CREATOR_TOOL, READ_VIDEO_TOOL } from "@/lib/tools/live-tools/schemas";
import { runLiveTool, type LiveToolName, type LiveToolResult, type LiveToolRunner } from "@/lib/tools/live-tools";
import { creatorNiche } from "@/lib/kc/profile-role-map";
import { createStepTracker, stepDetail, stepKindOf, type StepFrame } from "@/lib/tools/chat-steps";
import { CARD_LINE_CAP, MAX_CARDS, corpusReferencesBlock, webSourcesBlock } from "@/lib/tools/blocks";
import { validateBlock } from "@/lib/tools/block-registry";
import { ASK_USER_TOOL, askUserBlock, newAskId, parseAskUserArgs, type AskQuestion } from "@/lib/tools/ask-user";
import { CREATIVE_THINKING_BUDGET, creativeOn } from "@/lib/engine/qwen/creative";
import { roleModel } from "@/lib/engine/qwen/roles";
import { createProseCallGuard } from "@/lib/tools/prose-call";
import { stripLeakedReasoning, capRunawayProse } from "@/lib/tools/reasoning-leak";
import { withChatVoice } from "@/lib/tools/chat-voice";
import { createDashGuard, plainDashes } from "@/lib/tools/plain-dashes";
import { createSearchGovernor } from "@/lib/grounding/search-budget";
import type { RetrievedExample } from "@/lib/grounding/types";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";
import {
  SKILL_CAPABILITIES,
  SKILL_REQUESTABLE_ACTIONS,
  isSkillInputAction,
  type SkillCapability,
} from "@/lib/tools/skill-capabilities";
import { parseVideoLink } from "@/lib/platform/video-link";
import { summaryNote } from "@/lib/threads/thread-summary";
import type { BillableAction } from "@/lib/pricing";
import type { NumenTier } from "@/lib/whop/config";
import { withUsageAction } from "@/lib/billing/usage-context";

// ─── In-thread input affordance (request_input) ──────────────────────────────
// A free, non-paid tool: instead of guessing a value (a URL, a concept, a niche) or answering in
// prose, the model asks for what a skill needs by surfacing an inline FIELD in the thread. The loop
// services the call by emitting an `input-request` block (the field) — the client runs the skill on
// its OWN dedicated route on submit. Kind/label/placeholder come from SKILL_CAPABILITIES, set HERE,
// never by the model (no model-generated UI): the model only chooses WHICH action to request, and may
// pass an optional `value` to pre-fill a text field with something the creator already stated.
const REQUEST_INPUT_ACTION_LINES = SKILL_REQUESTABLE_ACTIONS.map(
  (a) => `- "${a}": when ${SKILL_CAPABILITIES[a].when}.`,
).join("\n");

export const REQUEST_INPUT_TOOL = {
  type: "function",
  function: {
    name: "request_input",
    description:
      "Surface an inline INPUT FIELD in the thread to collect what a skill needs before it runs — " +
      "instead of guessing, inventing a value, or just asking for it in prose. Call this when the " +
      "creator clearly wants one of these skills:\n" +
      REQUEST_INPUT_ACTION_LINES +
      "\nSome fields need nothing typed (e.g. an account read) — it renders a single confirm button. " +
      "After calling it, add ONE short line telling them to fill the field (or press the button). " +
      "NEVER invent the missing value yourself, and never claim a result before they submit.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [...SKILL_REQUESTABLE_ACTIONS],
          description: "Which skill to run once the creator submits the field (or taps the button).",
        },
        value: {
          type: "string",
          description:
            "OPTIONAL — something the creator ALREADY gave you in their message, used to PRE-FILL the " +
            "field so they review-and-go instead of typing it twice. They can still edit it. " +
            "For 'explore': the field runs a keyword search matched against video CAPTIONS, so distill " +
            "their ask into the SHORT niche term (2-4 words) such a caption would actually contain — " +
            "'videos where chefs review kitchen gadgets' → 'kitchen gadget review', or an @handle if " +
            "they named a competitor. Never quote their sentence back as the value and never include " +
            "the platform name; distilling their own words this way is not inventing. " +
            "For 'read': the concept text they named. For 'remix' and 'test': the " +
            "video LINK they pasted, copied exactly. Omit entirely when there is nothing to pre-fill — " +
            "never invent a value, and never pass one for 'account' (it needs nothing typed).",
        },
      },
      required: ["action"],
    },
  },
} as const;

/** Server-side cap on a model-supplied prefill value (mirrors the read/chat route ask caps). */
const PREFILL_CAP = 2000;

/**
 * Validate + normalize a model-supplied prefill against the shape the capability declares
 * (SKILL_CAPABILITIES[action].prefill). Returns undefined when the field is not prefillable, the
 * value is absent/blank, or it does not match the declared shape — and an unmatched value is
 * DROPPED rather than passed through, so the model can never seed a field with something that
 * field would visibly reject.
 *
 * The URL shapes matter because a pasted link is exactly what a creator should not have to type
 * twice: `remix` and `test` are seeded with a TikTok or Instagram video link only (parseVideoLink, the
 * parser both routes gate with, so client, loop and route can't disagree).
 */
function resolvePrefill(shape: SkillCapability["prefill"], raw: unknown): string | undefined {
  if (!shape) return undefined;
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().slice(0, PREFILL_CAP);
  if (value.length === 0) return undefined;
  switch (shape) {
    case "text":
      return value;
    case "url":
      return /^https?:\/\/\S+$/.test(value) ? value : undefined;
    case "video-url":
      return parseVideoLink(value) !== null ? value : undefined;
    case "tiktok-url":
      return parseVideoLink(value)?.platform === "tiktok" ? value : undefined;
  }
}

// ─── Streaming completion seam ───────────────────────────────────────────────

/** One streamed chunk (the OpenAI/DashScope streaming delta shape we consume). */
export interface StreamChunk {
  choices?: Array<{
    /** Set on a round's last chunk: "length" means the round hit `max_tokens` (a call's arguments are cut off). */
    finish_reason?: string | null;
    delta?: {
      content?: string | null;
      tool_calls?: Array<{
        index?: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
  }>;
}

/** A streaming completion: params in → an async-iterable of chunks out. Injectable for tests. */
export type StreamingChatComplete = (
  params: Record<string, unknown>,
  opts?: { signal?: AbortSignal },
) => Promise<AsyncIterable<StreamChunk>>;

const defaultStreamComplete: StreamingChatComplete = async (params, opts) => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { getQwenClient } = require("@/lib/engine/qwen/client");
  return getQwenClient().chat.completions.create({ ...params, stream: true }, opts?.signal ? { signal: opts.signal } : undefined);
};

// ─── Public types ────────────────────────────────────────────────────────────

/**
 * One prior conversation turn, as the loop replays it to the model.
 *
 * `toolRuns` is the fix for a thread that poisons its own later turns. A turn that dispatched a
 * skill persists TWO things: the cards (their own message row) and the model's closing line ("Five
 * hooks are on screen."). The route can only replay the second — card blocks are filtered out of the
 * anchor — so the transcript used to show a bare assistant sentence claiming five hooks exist, with
 * nothing anywhere saying a tool produced them. Asked for hooks again, the model did the only thing
 * that transcript supports: it reproduced the sentence and called nothing. Zero cards, and the UI
 * insisting five were on screen (confirmed live, 3/3 offline).
 *
 * A prompt clause could not fix this — the precedent IS the transcript. So the transcript now tells
 * the truth: a turn carrying `toolRuns` is replayed as the tool-call exchange it actually was
 * (assistant → tool_calls, tool result, then the closing line), which is byte-for-byte the shape
 * this loop builds for a live turn. The sentence stops reading as a template a model can type and
 * starts reading as what follows a tool call.
 */
export interface ChatAgentPriorTurn {
  role: "user" | "assistant";
  text: string;
  /**
   * Skills this assistant turn actually ran, in run order — reconstructed by the caller from the
   * card blocks it persisted. Ignored on a user turn, and ignored for any tool not currently BOUND
   * (an unbound name in the replayed transcript would advertise a tool the model cannot call).
   */
  toolRuns?: Array<{
    /** The tool name as bound here (`SkillTool.name`, e.g. "generate_hooks"). */
    name: string;
    /** How many cards it produced — the same count the live tool result reports. */
    cards: number;
    /** The subject it ran on, for the replayed arguments. Falls back to the turn's own text. */
    topic?: string;
    /**
     * The identifying line of each card, in order — what the creator is actually looking at.
     *
     * The count alone proved a tool RAN, which was all the prior-turn fix needed. It left the model
     * unable to discuss its own output: asked "Which of these hooks is strongest?" — a shipped
     * follow-up chip — it replied "I don't have the specific hook lines you're referring to in front
     * of me. Paste the 2–3 options you're debating", about cards the app had just rendered.
     *
     * Capped by the caller (chat-prior-turns.ts). Omitted entirely for an UNBOUND tool, because
     * `replayPriorTurn` drops those runs to plain text — so an anonymous visitor, who binds no
     * generators, never receives the lines of a pack they did not pay for.
     */
    lines?: string[];
  }>;
  /**
   * Results of skills the agent did NOT call — a Test, an account read, an Explore, a Read, a
   * Remix, a Predict — which the creator ran from their own surface into this same thread. One
   * compact line each (built by chat-prior-turns.ts).
   *
   * They are NOT tool runs and must never replay as one: the agent did not call them and for most
   * it has no tool to call, so naming one would advertise a door that does not exist. But leaving
   * them out entirely is what made the co-pilot amnesiac about the creator's actual work — 11% of
   * everything persisted into the shared thread, and precisely the non-generator skills.
   *
   * A turn may carry ONLY these (text empty): a skill run from the pill persists its card and no
   * text row, so the record is the whole turn.
   */
  skillRecords?: string[];
  /**
   * Addresses of the remix sheets on screen in this turn — `blueprintId` + `variant`, plus the hook
   * for readability — so the `revise_remix` tool (phase 5) can know WHICH sheet a later "make it
   * punchier" refers to. There is no live tool-result path and no `role:"tool"` object for remix
   * cards, so this is the only channel the model ever sees these addresses through: it rides in
   * `replayPriorTurn` as a fenced data block on the SAME thread-state note as `skillRecords`
   * (`chat-prior-turns.ts` collects both from the same `remix-card` block).
   *
   * Omitted when no remix card in the turn carried a `blueprintId` — a card whose blueprint row
   * failed to persist (run route strips the props) is a normal card, not an error, and simply
   * contributes no address.
   */
  remixSheets?: Array<{ blueprintId: string; variant: number; hook: string }>;
  /**
   * The question panel this assistant turn showed (Part 2: the chat model's `ask_user` call), and the creator's
   * answer as the option labels they picked, or null when their next message was not an answer. Replayed as the
   * ask_user call and its tool result, the last thing in the turn (after any `toolRuns`). Built by
   * chat-prior-turns.ts from the stored `ask-user` block and the answering user row.
   */
  askUser?: {
    toolCallId: string;
    questions: AskQuestion[];
    answer: Array<{ question: string; picked: string[]; other?: string }> | null;
  };
}

export interface ChatAgentStreamInput {
  /** The creator's message this turn — as sent to the model (may be the grounding-assembled bundle). */
  ask: string;
  /** Shared skill context (platform, profileRow, audience, onStage) — same shape the skills already use. */
  context: SkillRunContext;
  /** The fully-built system prompt (KC chat prompt + cheap assembleBundle grounding), built by the route. */
  systemPrompt: string;
  /** Prior conversation turns (role + text), oldest→newest. */
  priorTurns?: ChatAgentPriorTurn[];
  /**
   * The chat's rolling summary (spec docs/superpowers/specs/2026-12-08-chat-rolling-summary-design.md §4.4):
   * what the turns before `priorTurns` said and decided, folded in the background. Replayed as ONE app note
   * right after the system message, so the system prompt stays byte-stable; never a prior turn, so the
   * generators' conversation digest and repeat-ask detection never read it. Empty or absent: no note.
   */
  threadSummary?: string;
  /**
   * The creator's RAW message this turn — their own words, not `ask`.
   *
   * `ask` is the assembled grounding bundle, and `priorTurns` are strictly the turns BEFORE this
   * one (the route loads them before it persists this one). So without this field the conversation
   * digest handed down to a generator was missing the very message being answered: "give me hooks,
   * but keep them under 30s" reached the generator only as whatever the chat agent folded into
   * `topic`, and on a thread's first generating turn the digest was empty. See
   * `buildConversationDigest`.
   *
   * Only ever read for the digest — it is not replayed as a message (the loop already sends `ask`
   * as the live user turn), so leaving it unset changes nothing but the digest.
   */
  currentAsk?: string;
  /**
   * A generator the CREATOR already chose — the `skillKey` of a follow-up chip they tapped
   * ('ideas' | 'hooks' | 'script'). Pins the FIRST round's `tool_choice` to that tool.
   *
   * WHY THIS IS NOT "dispatch more". A tapped chip is a command issued under cards that already fix
   * the subject; the model's job on that turn is to write the arguments and the closing line, not to
   * decide whether the creator meant it. Left to `tool_choice: "auto"` it decided wrong every time:
   * "Give me a few more hook options." reads as subject-less, so the directive's "too vague or too
   * generic → push back ONCE" clause fired and nothing ran (0/3, unchanged by the §4 fix). The
   * sentence cannot be re-worded out of that — prompt text was tried and reached 1/3 while
   * destabilising sibling chips.
   *
   * Scope is deliberately narrow, so this cannot leak into ordinary asks:
   *   · only set when the client names a skill (a TYPED message never does — controls stay untouched);
   *   · only honoured when that skill is actually BOUND this turn, so an anonymous visitor with
   *     `skills: []` silently gets the unpinned path rather than a forced paid run;
   *   · round 1 ONLY — the model must be free to write the closing line once the tool has returned,
   *     and a pin left in place would make it call the same tool every round.
   * The gate still runs: a pinned call is admitted, priced and billed exactly like a chosen one.
   */
  forceSkill?: string;
  /**
   * THE PROSE-CALL PIN (2026-08-13, flagged OFF) — `guessSkill`'s guess, to pin ONE more round with
   * if the model writes a tool call as creator-visible text instead of making it.
   *
   * The route owns the scoping (flag, typed asks only, never a sealed visitor) exactly as it does
   * for the guess pin, so what arrives here is already "the skill to pin, if the trigger fires".
   * Null/absent leaves the turn byte-identical.
   *
   * 🔴 THIS IS THE GUESS, NOT THE NAME THE MODEL WROTE, and the distinction is load-bearing: in 3 of
   * the 8 recorded fires the model emitted `generate_ideas(...)` for an ask that says *hooks* — the
   * model that failed to express the call also picked the wrong tool, so pinning to its own name
   * produces the wrong artefact 38% of the time. The emitted call is the TRIGGER; this is the TARGET.
   *
   * See prose-call.ts for the measurement and for why this trigger is safe where the one
   * `guess-pin.ts` rejects is not.
   */
  proseCallPin?: string;
  /**
   * Stage B (B1): the exact line a card CTA was pressed on — the clicked hook a script must
   * open from, the idea a hooks run develops. Rides as DATA next to `forceSkill` (same scope:
   * honored only on the round-1 pinned call) and OVERRIDES whatever anchor the model wrote,
   * because the creator's click names a specific line and a paraphrase of it is a different
   * anchor. Without a pinned skill it is ignored — a typed message never sets it.
   */
  forceAnchor?: string;
  /**
   * Stage B (B2): the pack a tapped chip refers to ("Punch them up" under 5 hooks), carried
   * as DATA by the client that can see the cards. Same scope + override rule as forceAnchor.
   */
  forceCards?: string[];
  /**
   * Stage B (B2): bind the `cards` slot on the generator tool schemas so a typed "rewrite
   * these" can carry the pack. Route-gated (one-brain flag); off ⇒ schemas byte-identical.
   */
  cardsSlot?: boolean;
  /** Bind the corpus search tool (grounding-as-a-tool). Gated by GROUNDING_CHAT_TOOL at the route. */
  grounding?: boolean;
  /**
   * Phase 2: bind `emit_card`, so the model can answer with composed CARDS instead of prose.
   *
   * Route-gated (`COMPOSED_CARDS`) and DEFAULT OFF, unlike grounding — the contract has not been
   * measured against a live model yet (that is the spike re-run), and this changes what every chat
   * turn is allowed to produce. Off ⇒ the request is byte-identical to the one shipped today.
   *
   * Free, like `request_input` and `search_corpus`: `emit_card` renders an answer the model has
   * already thought of. It never reaches the gate and never bills.
   *
   * Bound whenever this is on, except on a turn the artefact guard covers (`cardsBound`).
   */
  composedCards?: boolean;
  /** Streamed answer tokens, in order. */
  onToken: (delta: string) => void;
  /** A skill's card-block, as it is produced (streamed to the client + collected for persistence). */
  onBlock: (block: unknown) => void;
  /**
   * Fired the moment the agent COMMITS to running a skill — with the skill's DISPLAY key
   * (`SkillTool.skillKey`: 'ideas' | 'hooks' | 'script' | …), BEFORE `run` and before any stage
   * event. The route streams it as the `dispatch` SSE event so the client can label its progress
   * capsule and seed the right stage plan while the skill is still spinning up. NOT fired for the
   * free tools (request_input / search_corpus) — nothing runs on those.
   */
  onDispatch?: (skill: string) => void;
  /**
   * What the chat is doing while it works (step progress spec §4.1, §4.2): a library search, a web lookup, a
   * page read or a card being composed. `active` the moment a tool this round binds streams its name in,
   * `active` again with the model's own words once its arguments are complete, then `done` exactly once on
   * every path. The route streams it as the `step` SSE frame; live only, never saved.
   */
  onStep?: (frame: StepFrame) => void;
  /**
   * A dispatched skill's run ended, with the same display key `onDispatch` sent: `ok` when it returned its
   * result, not `ok` when it threw or, for a generator (`primaryArg` "topic": ideas, hooks, script), made no
   * card — a run with nothing to show is a failure, not a success. Not fired for a run Stop cancelled, nor
   * for a run whose row could not be written (that ends the turn). The route turns it into the end of the
   * run's checkpoints (spec 2026-12-07 §3.3a.3, §3.3a.4: the chat's read_concept's one step; a run that
   * made nothing gets the cross where it stopped). A listener that throws is logged and ignored.
   */
  onSkillEnd?: (skill: string, ok: boolean) => void;
  /**
   * Fired when a billable skill is REFUSED by the gate, with the structured 402 body. The route
   * streams it so the client can raise the credit wall — the same dialog, with the same server
   * sentence, that a 402 from the skill's own route would have raised.
   */
  onCreditWall?: (quota: unknown) => void;
  /**
   * Free-tool side channel; fires on `revise_remix` success only. Called by Task 5's handler
   * ONLY after a successful write, with the revised sheet's address (`blueprintId` + `variant`) —
   * there is no live tool-result path and no `role:"tool"` object for remix cards, so this is the
   * only way the client learns a sheet already on screen was just rewritten. The route streams it
   * as the `revised` SSE event; the client turns it into an explicit refetch signal (nonce +
   * RemixRefreshContext) because RemixBeats fetched its sheet once on mount and the thread reload
   * never remounts it. Nothing calls this yet — Task 5 wires the call.
   */
  onRevised?: (info: { blueprintId: string; variant: number }) => void;
  /** CHAT_ROUTER: the chat model is offered no generator tool; replays keep their tool runs; no pins. */
  routerMode?: boolean;
  /**
   * CHAT_APIFY_TOOLS (Part 2 §5): bind the live tools, read_video, find_videos and read_creator. Independent of the
   * router; never on a turn the artefact guard covers (a sealed visitor's). Unset or false: the request is the one
   * sent without it (no tool, no directive line).
   */
  liveTools?: boolean;
  /** What the router decided this turn, executed by the loop as a synthesized tool call before round 1. */
  routed?:
    | { kind: "run"; skill: string; args: SkillToolArgs; alsoAnswer: boolean }
    | { kind: "field"; action: string; prefill?: string }
    | { kind: "ask"; block: unknown };
  /**
   * CHAT_LIBRARY_PREFETCH (Task 15): the library search the route ran beside the router, for a turn the router sent
   * to chat. Round 1 reads it as a `search_corpus` call already made, with its result and one app note, and is offered
   * neither `search_corpus` nor `emit_card`, so it answers in words. The Sources (only the rows the answer names) come
   * after the words, in `afterText`. No library step, live or stored: the Sources card carries the proof, and the words
   * never move (ruling, fix round 2). Ignored unless router mode with no `routed` decision and grounding on: anywhere
   * else the requests are the ones sent without it.
   */
  prefetched?: PrefetchedSearch;
}

/** A library search made before the model speaks (`prefetched`): `executeCorpusSearch`'s own result for `args`. */
export interface PrefetchedSearch {
  args: { query: string };
  /**
   * The creator's own words this turn, one line, capped: what the Sources say they matched. Never the query itself,
   * which may carry the previous ask and the niche.
   */
  ask: string;
  /** The tool result the model reads, as `executeCorpusSearch` returned it. */
  content: string;
  /** The rows that may go under a Sources header (the warrant's citable subset). */
  citable: RetrievedExample[];
  record: ToolCallRecord;
}

/** The seeded search's call id (`prefetched`): the assistant message that carries it and its result share it. */
export const PREFETCH_CALL_ID = "prefetch_1";
/**
 * What the seeded result adds for the model (`app_note`). In the tool result, not the system prompt, so the system
 * prompt stays byte-stable with the flag off and the prefix cache holds. It asks for the handle because the Sources
 * show only the creators the answer names: a walk saw rows used as proof with no name, and no Sources under them. And
 * it names the library as the creator knows it: answers said "from the corpus" (ruling, fix round 2).
 */
export const PREFETCH_NOTE =
  "The app ran this search before you spoke. Answer now in words, grounded on these rows and following HONESTY " +
  "ABOUT PROOF. When you use a row as an example, name its creator by the handle it gives. To the creator, call " +
  "this the library of proven videos (or just proven videos), never the corpus. If none of them fit the question, " +
  "answer from what you know and do not mention them.";

/** The seeded result with its app note, or the result as it was if it is not a JSON object. */
function withPrefetchNote(content: string): string {
  try {
    const parsed: unknown = JSON.parse(content);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return JSON.stringify({ ...parsed, app_note: PREFETCH_NOTE });
  } catch {
    /* not JSON: handed over unchanged */
  }
  return content;
}

/**
 * The rows whose creator the answer names, in the rows' own order. A row with no handle is never named. Named is:
 * - the handle, case-insensitive, with or without the `@`, as a word of its own ("glaze.dailytips" is not
 *   "glaze.daily"; a full stop after a handle ends the sentence, not the handle);
 * - or the handle written as a name: two or three capitalized words, apart only by spaces, that spell it ("Mara
 *   Quill's" for maraquill; a probe answer named a creator so). Capitalized only: "quiet clay lessons" in a sentence
 *   is words.
 */
export function rowsNamedIn(text: string, rows: readonly RetrievedExample[]): RetrievedExample[] {
  const plain = text.replace(/\\/g, "").toLowerCase();
  const names = capitalizedNames(text);
  return rows.filter((row) => {
    const handle = (row.handle ?? "").trim().replace(/^@+/, "").toLowerCase();
    if (!handle) return false;
    const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?<![a-z0-9_.])@?${escaped}(?!\\.?[a-z0-9_])`).test(plain)) return true;
    const spelled = handle.replace(/[^a-z0-9]/g, "");
    return spelled.length > 0 && names.has(spelled);
  });
}

/** Every run of two or three capitalized words apart only by spaces, letters and digits only, lower-cased and joined. */
function capitalizedNames(text: string): Set<string> {
  const words = [...text.matchAll(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g)].map((m) => ({
    word: m[0].replace(/['’]s$/i, ""),
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
  }));
  const out = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    let joined = "";
    for (let n = 0; n < 3 && i + n < words.length; n++) {
      const w = words[i + n]!;
      if (!/^[A-Z]/.test(w.word)) break;
      if (n > 0 && !/^ +$/.test(text.slice(words[i + n - 1]!.end, w.start))) break;
      joined += w.word.toLowerCase();
      if (n > 0) out.add(joined);
    }
  }
  return out;
}

/**
 * The id of the tool call the loop synthesizes for a routed decision (`routed`): the assistant message that
 * carries it and the tool result that answers it share it, as a model call's do.
 */
export const ROUTED_CALL_ID = "route_1";

export interface ChatAgentStreamResult {
  /** The full streamed assistant text (for persistence as a markdown turn). */
  text: string;
  /** Each skill that ran, with its block-cards (the route persists these). */
  skillRuns: SkillRunOutput[];
  /**
   * Non-skill UI affordance blocks the loop emitted this turn (an `input-request` field from
   * request_input). Emitted via onBlock for the live render AND returned here so the route PERSISTS
   * them — without persistence the field would vanish the moment the turn completes and the client
   * reloads the thread from the server. Empty on a normal turn.
   */
  uiBlocks: unknown[];
  /**
   * Telemetry: every tool the model called. `kind` is set on an `emit_card` call that rendered nothing: why, as a
   * short code (the route's `chat card` log carries these, never the note's text).
   */
  toolCalls: Array<{ name: string; ran: boolean; note?: string; kind?: EmitCardFailureKind }>;
  /**
   * Blocks drawn under the answer's words (already emitted via onBlock): a prefetched answer's Sources (`prefetched`).
   * The route writes them in their own row after the text row, so the stored order is the drawn one.
   */
  afterText?: unknown[];
}

/**
 * THE MONEY SEAM — admission + the till, for a skill the AGENT decided to run.
 *
 * A skill reached through the pill goes to its own route, which gates before spending and bills on
 * delivery. A skill reached through the agent goes through THIS loop, which called the runner
 * directly and charged nothing — so the same hooks pack cost 1 credit when pressed and 0 when
 * asked for. Chat was the free door into the paid engine, and the pill was the only thing keeping
 * most traffic off it.
 *
 * Supplied by the route (it holds the supabase client + the user); injectable so the loop stays
 * network-free under test.
 */
export interface SkillBilling {
  /**
   * Admission for one run of `action`, priced. Called BEFORE the runner — a refused run must cost
   * nothing. `reason` is the honest creator-facing sentence (the same copy the 402 wall shows);
   * the loop hands it to the model as a tool result to relay, since a mid-stream turn cannot
   * become a 402.
   */
  gate: (action: BillableAction) => Promise<{
    allowed: boolean;
    reason?: string;
    tier?: NumenTier | null;
    /**
     * The structured 402 body a dedicated route would have RETURNED. Carried so the client can
     * raise the same paywall dialog here: a streaming turn can't answer 402, and without this the
     * creator hits the wall as a sentence in the chat with no upgrade door — the worst possible
     * moment to lose one. The loop just relays it; `credit-wall.ts` decides what to draw.
     */
    quota?: unknown;
  }>;
  /**
   * Bill a DELIVERED run. Best-effort by contract — never throws, never blocks the answer. Takes
   * the `tier` the gate resolved, so the ledger row is stamped with the plan that was checked
   * rather than one re-read afterwards (they can differ mid-turn, and the gate's is the true one).
   */
  bill: (action: BillableAction, tier?: NumenTier | null) => Promise<void>;
}

export interface ChatAgentStreamDeps {
  streamComplete?: StreamingChatComplete;
  skills?: SkillTool[];
  executeCorpus?: typeof executeCorpusSearch;
  retrieve?: typeof retrieveCachedExamples;
  model?: string;
  seed?: number;
  /**
   * The web tools' runner (web-tool.ts). Unset: the real one, bound when `web` is on in creative.ts and the
   * turn can make things (an `unbound` turn never gets it). `null`: not bound.
   */
  web?: WebRunner | null;
  /**
   * The live tools' runner (live-tools/index.ts). Unset: the real one when `input.liveTools` is on. `null`: not bound.
   * Bound only with `input.liveTools` too, so a runner alone binds nothing.
   */
  live?: LiveToolRunner | null;
  maxRounds?: number;
  /** Paid-engine leash: skill invocations per turn (skills hit the paid engine). */
  maxSkillRuns?: number;
  /**
   * Gate + till for billable skills. **Omitting it does not make them free** — a skill that
   * declares a `billable` action and has no way to charge for it is REFUSED, loudly, rather than
   * run for nothing. Failing closed is the whole point: the defect this seam exists to fix was an
   * ungated path nobody noticed, and a silent free fallback would rebuild it the first time a
   * caller forgot to wire this.
   */
  billing?: SkillBilling;
  /**
   * "This turn belongs to a visitor who has not paid" — stated as a FACT by the caller, not
   * inferred here. Turns the artefact guard on.
   *
   * ⚠️ WHY THIS EXISTS, and why inferring it was a latent revenue defect. The guard used to arm
   * itself purely from `splitSkills(skills).generators.length === 0`, i.e. from the CONSEQUENCE of
   * being anonymous rather than from the fact. That held only while `FREE_SKILL_TOOLS` was empty —
   * and it is DERIVED (`SKILL_TOOLS.filter((s) => !s.billable)`), so it is empty by accident of
   * pricing, not by design. Add ONE non-billable skill whose `primaryArg` is "topic" (the default)
   * and `generators.length` becomes 1, `unbound` flips to false, and the guard SILENTLY TURNS OFF
   * for every anonymous visitor. No test fails; nothing logs.
   *
   * That is not hypothetical: a free tier is exactly what makes a skill non-billable, so the
   * planned credits→limits move is the most likely thing to arm it. The guard now keys on the same
   * fact the route already uses to decide what to bind (`isProductSealed`), so the two cannot
   * drift. `unbound` is still honoured as a belt-and-braces fallback for callers that bind nothing.
   */
  sealedVisitor?: boolean;
  /**
   * "Some skills are missing from `skills` because they already ran in this answer" — a "Retry the
   * rest" turn (turn durability spec §4.5), which binds none of the skills its cut-off turn delivered.
   * Stated by the caller, like `sealedVisitor`, because a resume chain can withhold EVERY generator,
   * and "nothing bound" must then not read as an unpaid visitor: for a creator who is not sealed, the
   * directive says the skills already ran (not "needs a plan"), `unbound` alone does
   * not arm the artefact guard, and a call to a withheld skill is told it already ran. A sealed
   * visitor is unaffected.
   */
  generatorsWithheld?: boolean;
  /**
   * With `generatorsWithheld`: the skill keys whose cards already landed in this answer. A call to one of
   * these is told it already ran; a call to any other withheld paid skill is told to finish in words
   * (the creator can send a new message to run it). Owner ruling 2026-12-07: words only once cards
   * have landed.
   */
  deliveredSkills?: readonly string[];
  /**
   * Phase 5: the write seam for the FREE `revise_remix` tool — the service client + resolved
   * user id, plus the repo/generator functions (injectable for hermetic tests; default to the
   * real ones). `onRevised` is threaded in separately, from `input.onRevised`, at call time — it
   * is not part of this because it belongs to the CALL, not to the wiring.
   *
   * Omitting this does NOT disable the tool — it stays bound in `tools`, like `request_input` —
   * a call just refuses honestly ("revise isn't available right now") instead of crashing, the
   * same fail-closed shape `billing`'s "no seam" case uses for skills.
   */
  remix?: Omit<ReviseRemixDeps, "onRevised">;
  /**
   * The turn's Stop (spec §4.4). Checked at every round boundary, before each tool call (so before a
   * run is admitted, ahead of `billing.gate`, and before any free tool), before a sources card, and
   * when a run returns (before it is written, billed or streamed); passed to
   * `streamComplete`, so the model's stream is cut mid-token. A run that returns after Stop is
   * discarded whole. Unset: the turn cannot be stopped, as before.
   */
  signal?: AbortSignal;
  /**
   * Called at the start of every round after the first, and when a skill run returns (spec §4.2,
   * §4.4): the route reads the Stop flag here and aborts `signal` if it is set. Unset: no read.
   */
  checkpoint?: () => Promise<void>;
  /**
   * Writes one skill run's row (run header + cards) the moment the run returns, BEFORE it is billed
   * or streamed (spec §4.3: write → bill → deliver, the dedicated skill routes' order). `index` is the
   * run's position in the turn. A throw ends the turn before the bill and before any frame, so a run
   * the thread does not hold is never charged. Called only for a run with cards. Unset: nothing is
   * written here.
   */
  persistRun?: (run: { name: string; skillKey?: string; blocks: unknown[] }, index: number) => Promise<void>;
}

const DEFAULT_MAX_ROUNDS = 4;
/**
 * Composed-card turns get more rounds, because searching SPENDS them: a model that searches once
 * per round reaches 4 with nothing composed. Measured at 4 rounds flash finished 4/6 with two
 * misses being the cap itself; at 6 it reached 5-6/6. Unused rounds cost nothing — the loop breaks
 * as soon as the model stops calling tools.
 */
const COMPOSING_MAX_ROUNDS = 6;
/** Room for a card beside the prose (and for reasoning, which draws on the same budget when on). */
const COMPOSING_MAX_TOKENS = 4000;
/**
 * The composing cap under the router with reasoning off (ruling 2026-12-11). Measured 2026-12-11, local, qwen4-max,
 * router mode, three comparison asks: 21 cards rendered, the largest 569 completion tokens (of the 14 with usage
 * recorded), the longest arguments 2,171 characters, text rounds under 200. Twice a card call ran away: its arguments
 * opened `cards` as an object, the round ended on `max_tokens` (4000) after ~34 s with nothing streamed, and no card;
 * the one retry rendered both times. A card call's arguments arrive only at the end of its round, so nothing can stop
 * a runaway earlier than the cap. 2000 is the cap every other chat turn has. Re-measured with 2000: two runaways ended
 * at 18.5 and 18.7 s (one of the shape above, one a `cards` string repeating one slot until the cap), both retries
 * rendered. The largest card it must still fit: a 4-card format-set at 1,292 completion tokens, so a 6-card set (the
 * recipe's ceiling) would come close. Reasoning on (`CHAT_THINKING`) or the router off keeps COMPOSING_MAX_TOKENS.
 */
const ROUTER_COMPOSING_MAX_TOKENS = 2000;
/**
 * CHAT_THINKING - reasoning on the chat's own turns. OFF unless the env says exactly "true".
 *
 * Until 2026-12-07 thinking followed `composing`, and `composing` (`COMPOSED_CARDS`) is default-ON,
 * so every signed-in turn reasoned before its first character. Measured on qwen4-max, 27K-char
 * system prompt, no tools: first text 6.3 s / 5.0 s thinking (budget 1500) against 1.9 s / 1.8 s
 * without, both answers right. The card rate held without it: the three comparison asks of
 * `scripts/probe-composed-card-rate.ts`, twice each, fresh threads, local dev on qwen4-max carded
 * 6/6 thinking OFF, against 5/6 thinking ON on production the day before (same asks, same design).
 * n=6 per arm cannot tell those rates apart; it does rule out the collapse that would block this.
 * The non-comparison asks (asks 2-4 of the same script) were re-measured 2026-12-07 on qwen4-max with
 * thinking OFF, local dev, one fresh thread each: 2/3 carded. Endings (first text 13.9 s) and
 * story-time structure (15.1 s) composed a card; the format breakdown ran 3 library searches and
 * answered in prose (~87 s, machine heavily loaded). With the comparison check (6/6), 8/9. One
 * sample per ask, so a rate, not a verdict; rollback is `CHAT_THINKING=true` + redeploy.
 *
 * "true" turns it back on for every turn (the rollback), with the 1500 cap on the big model.
 * `max_tokens` stays keyed to `composing`, so a composing turn keeps its room either way.
 */
function chatThinkingEnabled(): boolean {
  return process.env.CHAT_THINKING === "true";
}
const DEFAULT_MAX_SKILL_RUNS = 2;
/**
 * F-1 containment (Stage A): cap on the text a round may stream AFTER a skill has
 * delivered cards. The directive asks for ONE short closing line, but ~1 run in 3 the
 * model re-answered the whole pack in markdown under the cards (measured 4,625 chars —
 * 10 hooks in two formats for a 5-hook run). 600 chars is a generous 3–4 sentences;
 * a re-answer cannot fit. Pre-tool rounds are uncapped — refusals and plain chat need prose.
 */
const POST_TOOL_TEXT_CAP = 600;
/**
 * The same budget on a turn whose routed run comes with a question (`routed.alsoAnswer`): the closing round
 * answers it in at most three sentences and writes nothing else. Each round after the cards streams at most this
 * much, cut live where the cap falls, so it is kept wider than three sentences need. Unlike a closing line, a
 * side answer is never dropped for length at assembly: it is drawn under the cards, so the stored text is the one
 * that streamed (the dash pass may lengthen a cut round, and two rounds may add up past the cap).
 */
const ALSO_ANSWER_TEXT_CAP = 900;
/**
 * A routed run's whole note when the creator's message also asks a question (Task 13): its text is drawn under
 * the cards as the answer (`sideAnswer`), so it must be only the answer. It replaces the closing-line note, which
 * asks for the very line about the cards this forbids (the walk saw two answer sentences, then three about the cards).
 */
const ALSO_ANSWER_NOTE =
  "The creator's message also asks a question. Your whole reply is the answer to it, in at most three " +
  "sentences, and nothing about the cards: they are already on screen, so do not list, name, rank or " +
  "introduce them, and add no line about what to do with them.";
/** Live tool calls a chat turn may make (Part 2 §5): each spends the Apify plan and takes 30 to 90 seconds. */
const MAX_LIVE_CALLS = 1;

/**
 * Split the bound skills into the two things the directive has to say different sentences about.
 *
 * A GENERATOR makes new content from a subject (`primaryArg` "topic") — that is what "dispatch
 * eagerly" and the anonymous HARD LIMIT are both about. An ANALYSIS skill scores something the
 * creator already wrote (`primaryArg` "draft"); telling the model to call it "to MAKE content"
 * would be wrong, and listing it among the generators is how an unbound-session refusal would
 * start naming a tool that is not a generator at all.
 */
function splitSkills(skills: readonly SkillTool[]): { generators: string[]; analysis: string[] } {
  const generators: string[] = [];
  const analysis: string[] = [];
  for (const s of skills) ((s.primaryArg ?? "topic") === "topic" ? generators : analysis).push(s.name);
  return { generators, analysis };
}

/**
 * The analysis skills' sentence. They score what the creator ALREADY wrote, so it is stated apart from the
 * eagerness rule (which is about making content): the trigger is possession of the exact text, and the failure
 * mode is paraphrasing it rather than being too slow to call. Said the same way with or without generators.
 */
function analysisLine(analysis: readonly string[]): string {
  return (
    `You also have ${analysis.join(" / ")} for judging writing the creator ALREADY has ` +
    "(pass the `draft` — their exact words, or a line from a card already on screen, copied " +
    "verbatim). Call it when they ask how something specific would land and you HAVE the " +
    "text; never paraphrase or invent the text, and when you do not have it, ask for it " +
    "with request_input instead. "
  );
}

/**
 * The tool-use directive the loop appends to the caller's system prompt. The loop OWNS this because it
 * owns the tools — the caller's prompt (e.g. KC_CHAT_SYSTEM_PROMPT) grounds voice/chat but says nothing
 * about the bound tools, so without this the model just writes the content inline instead of calling a
 * skill (observed live). The corpus line is added only when grounding is on (the tool is otherwise not
 * bound — naming an unbound tool invites a call that can't be serviced), and `generators` carries the
 * SAME rule for the skills: it lists what this caller actually bound, never the registry.
 */
function toolUseDirective(
  grounding: boolean,
  skills: readonly SkillTool[] = SKILL_TOOLS,
  cardsSlot = false,
  composedCards = false,
  web = false,
  /** No generator bound because each already ran in this answer (a paying creator's resume). */
  withheldOnly = false,
  /** CHAT_ROUTER: no generator is offered because the app runs them (spec §3). */
  routerMode = false,
  /** CHAT_APIFY_TOOLS: the live tools are bound (Part 2 §5). */
  liveTools = false,
): string {
  const { generators, analysis } = splitSkills(skills);
  // NAME ONLY WHAT IS BOUND. An anonymous /go visitor gets `skills: FREE_SKILL_TOOLS`, which is EMPTY
  // (every generator is billable), yet this directive used to advertise all three regardless. The model
  // duly called generate_hooks, the loop answered "unknown skill", and the model then wrote the hooks
  // out in prose — handing over the paid product for free through the one door that is free by design.
  // Same rule the corpus tool already follows two lines down: never name a tool that is not bound.
  const makeLine =
    generators.length > 0
      ? "You also have TOOLS that produce rich scored cards shown to the creator. To MAKE content call " +
        `${generators.join(" / ")} (pass the \`topic\`; pass an optional \`anchor\` for a ` +
        "chosen idea/hook to build on). " +
        "DISPATCH EAGERLY: when the ask is a clear request to make that content and you have a " +
        "workable subject, CALL the matching tool THIS turn — do NOT ask whether they want 'a card vs an " +
        "opinion', do NOT offer to run it, and do NOT write the content yourself first. Just call it. Stay " +
        "conversational only when the creator is genuinely just talking or thinking out loud, OR when the ask " +
        "is too vague or too generic to produce something non-obvious — then push back ONCE for a sharper " +
        "angle, and the moment you have a workable subject, call the tool. " +
        // Stage B (B2): only stated when the schemas actually carry the slot — naming a parameter
        // the tool does not declare invites malformed calls (same rule as unbound tool names).
        (cardsSlot
          ? "When they ask you to REWRITE or tighten cards already on screen ('rewrite these', " +
            "'punch them up'), pass those exact lines in the tool's `cards` argument, copied " +
            "verbatim from cards_on_screen — never run a fresh generation that ignores them. "
          : "") +
        // The analysis skills score what the creator ALREADY wrote (`analysisLine`).
        (analysis.length > 0 ? analysisLine(analysis) : "")
      : withheldOnly
        ? // Nothing generative is bound because every content tool already ran in this answer (a resume
          // of a cut-off turn). The creator has paid; "needs a plan" would be false.
          "The content tools already ran earlier in this answer, and their cards are on the creator's " +
          "screen. No content tool is available while you finish it. Do NOT make more content: no tool " +
          "call for it, and no ideas, hooks or script written out in prose. Finish the answer in words " +
          "from where it stopped; if the creator wants another run, they can send a new message. "
      : routerMode
        ? // CHAT_ROUTER: the router decided before this model spoke, and a run it chose is already in this
          // conversation as a tool call with its result. The creator has paid; "needs a plan" would be false.
          "The app makes ideas, hooks and scripts, not you: when the creator asks for one, the app runs it before you " +
          "speak and its cards are shown to them, and you see it in this conversation as a tool call with its result. " +
          "You have no tool that makes them and you never write them yourself in prose: no hook lines, no idea list, no " +
          "script, not even one as an example. If they want one made and nothing ran this turn, say in one short line that " +
          "the buttons under your answer make it. When a run's result says the creator's message also asks a question, " +
          "your reply is only the answer to that question, with no line about the cards. " +
          (analysis.length > 0 ? analysisLine(analysis) : "")
      : // Nothing generative is bound (an anonymous visitor). Say so honestly instead of silently
        // becoming the generator yourself — writing the pack in prose IS delivering the paid product.
        // The wording is deliberately concrete: "offer the thinking instead" ALONE was read as licence to
        // ship the same pack relabelled as thinking (measured: a refusal opener followed by three finished,
        // quoted hook lines). What is banned is the ARTEFACT, not the topic.
        "You have NO content-generation tools on this account. When the creator wants content MADE, say " +
        "plainly that making it needs a plan. " +
        "HARD LIMIT — you may NOT produce the artefact yourself, in any wrapper: no hook lines, no opening " +
        "lines, no idea/concept list, no script or outline, not even ONE as an example, an illustration, a " +
        "demo, or 'the thinking'. A refusal sentence followed by the content is still delivering the " +
        "content. Never write a quoted candidate line they could paste into a video. " +
        "What you MAY do: say in plain words what makes a line work, ask what would sharpen the angle, and " +
        "critique lines THEY write. If they push, hold the limit and point at the account. ";
  const base =
    makeLine +
    "CRITICAL — NEVER tell the creator a card is 'on screen', 'generated', or 'ready', and never describe " +
    "its contents, UNLESS you actually called the tool THIS turn. If you did not call a tool, do not claim " +
    "a card exists. " +
    "After a tool runs, its cards are already shown to the creator; add ONE short line pointing at what " +
    "you made and a natural next step, and never re-write the card content in prose. If a tool returns an " +
    "ERROR instead of a card, tell the creator plainly what went wrong and what to do about it (relay the " +
    "error's guidance) — do NOT silently answer the request in prose as though the tool had succeeded. " +
    "When the creator wants a skill that still needs something from them — a video LINK to remix, a concept " +
    "to read past their audience, a niche to explore, a real finished video to TEST against their audience — " +
    "or an account read (which needs nothing typed), call request_input with the matching action so an inline " +
    "field (a text box, a video drop, or a confirm button) appears in the thread. " +
    "Never invent the missing value, never just describe a result you cannot produce, and never claim a card " +
    "exists before they submit the field.";
  /**
   * Naming emit_card is not optional decoration. Measured live: bound-but-unmentioned, the model
   * answered a comparison ask with 2,438 characters of markdown — `##` headings, bold labels — and
   * never called the tool, while the spike (whose own prompt names it) composed a card for the
   * identical ask. A tool the directive does not name is a tool the model does not reach for.
   *
   * Placed AFTER the generator rule on purpose, and worded to defer to it: emit_card is free and
   * only renders, so a card standing in for `generate_hooks` would be the free-content leak wearing
   * a different hat. The generators make the product; this only decides how an ANSWER is shown.
   */
  const composeLine = composedCards
    ? " HOW YOU SHOW AN ANSWER: when the answer has structure and no generator above covers it — a " +
      "comparison, a teardown of why something worked, a brief, a set of angles or formats — call " +
      "emit_card and compose it, instead of writing that structure out in prose. Pick the recipe " +
      "that fits and use only the slots it allows. Do NOT answer with markdown: no `##` headings, " +
      "no bold section labels, no long bulleted essay — that structure belongs in slots, and the " +
      "creator sees the card, not your markup. After the card lands, add ONE short line and never " +
      "restate its contents. This never replaces a generator: if a paid tool above makes what they " +
      "asked for, call that instead." +
      // Under the router no paid tool is named above, so the deferral alone points at nothing.
      (routerMode ? " This never makes ideas, hooks or scripts: the app makes those." : "")
    : "";
  const groundLine = grounding
    ? " When a real, proven real-world example would make a strategy answer stronger, call search_corpus " +
      "and ground your answer on what it returns. Use its FILTERS when the creator names a constraint " +
      "(a platform, a format, a visual setting like greenscreen, an editing style, a niche) rather than " +
      "hoping a topical search surfaces it. " +
      // Warrant-vs-claim, stated where the model composes. The tool already computes `grounded` and
      // refuses to hand back citable rows without warrant; this is the language half of the same rule.
      "HONESTY ABOUT PROOF: the tool returns a computed `grounded` flag and a `note` — obey them. " +
      "Claim something is PROVEN only when you have at least three returned examples clearing 3× " +
      "against a stated baseline; with one example say 'one example', not 'this works'. When " +
      "`grounded` is false, say plainly that you have no proven examples for that subject — never " +
      "imply the corpus contains them, and never dress a craft reference as evidence. Cite only " +
      "creators and numbers the tool actually returned."
    : "";
  // Named only when bound, like every tool above. The web answers facts; the generators still make the product.
  const webLine = web
    ? " LIVE WEB: call web_search for a fact that changes or that you cannot know (a price, news, a launch, " +
      "what is trending this week, a creator's or a brand's latest), and read_page when the creator gives a link. " +
      "Use them only when the answer needs such a fact, at most twice a turn. Do NOT search for advice or craft you can " +
      "answer yourself (how often to post, what makes a hook work, how to film), and never to write ideas, hooks or " +
      "scripts (the tools above make those). Comparing craft approaches is craft too (which works better, X or Y, about " +
      "hooks, formats, lengths or posting): answer it from what you know, without the web. A lookup takes a while, so " +
      "say in a few words that you are checking before you call it. Say where a fact came from, and never state a number the lookup did not return."
    : "";
  // CHAT_APIFY_TOOLS: the live tools, named only when bound. Each spends the Apify plan and takes a while.
  const liveLine = liveTools
    ? " LIVE TOOLS: read_video reads a video from its link, find_videos searches TikTok or Instagram live for proven " +
      "videos when the library has none that fit, read_creator reads a creator's recent posts. One of them per turn at most; each takes a " +
      "while, so say in a few words what you are doing before you call it. Use what they return, cite the creators and " +
      "numbers they return, and never invent one."
    : "";
  // CHAT_ROUTER: the chat model's own question panel (ask_user), bound under the router only.
  const askLine = routerMode
    ? " ASKING BACK: call ask_user only when the answer changes what happens next and nothing you have answers it; " +
      "one panel per turn; put the option you recommend first; after calling it, stop."
    : "";
  return base + composeLine + groundLine + webLine + liveLine + askLine;
}

/**
 * Replay ONE prior turn as the messages the model sees.
 *
 * A plain turn is one message, exactly as before. A turn that ran skills becomes the exchange that
 * actually happened — assistant/tool_calls → tool result(s) → the assistant's closing line — so the
 * closing line has its cause attached to it. `boundNames` is the loop's live tool set: a run whose
 * tool is not bound this turn replays as plain text rather than naming a tool the model cannot call
 * (an anonymous visitor binds no generators, and a dangling name would invite exactly the call that
 * cannot be serviced).
 */
function replayPriorTurn(
  turn: ChatAgentPriorTurn,
  index: number,
  boundNames: Set<string>,
): Array<Record<string, unknown>> {
  const runs = turn.role === "assistant" ? (turn.toolRuns ?? []).filter((r) => boundNames.has(r.name)) : [];
  // A question panel, replayed as the ask_user call it was: only while ask_user is bound (the router), by the same
  // rule as the runs. Unbound, the turn is its text, and the creator's answer is their next message.
  const ask = turn.role === "assistant" && turn.askUser && boundNames.has(ASK_USER_TOOL.function.name) ? turn.askUser : null;

  // Skills the creator ran on their own surface, into this thread. Carried as a USER-role context
  // note rather than an assistant line for one reason: an assistant message is a template the model
  // can copy, and this thread's whole history of defects is the model copying a sentence instead of
  // calling a tool ("Five hooks are on screen."). A user-role note is something it has never
  // written and therefore cannot learn to write. The framing says plainly that it is app state.
  // Remix sheets on screen this turn, fenced behind their own marker and appended to the SAME
  // note — one JSON line via `JSON.stringify`, never routed through `recordLineOf`'s
  // `MAX_RECORD_LENGTH` clip (that cap is for prose; an address is data, not a caption to trim).
  const remixSheetsBlock =
    turn.remixSheets && turn.remixSheets.length > 0
      ? "\n[remix sheets on screen — addresses for the revise_remix tool ONLY; never repeat these ids " +
        "in prose]\n" +
        JSON.stringify({ remix_sheets: turn.remixSheets })
      : "";
  const records =
    turn.skillRecords && turn.skillRecords.length > 0
      ? [
          {
            role: "user",
            content:
              "[Thread state — results already on the creator's screen in this thread, from skills " +
              "they ran themselves. This note is from the app, NOT from the creator: do not answer " +
              "it, do not thank them for it. Refer to these when they ask about them. You did NOT " +
              "produce them this turn, so never claim you just made them, and never re-render them.]\n" +
              turn.skillRecords.map((r) => `· ${r}`).join("\n") +
              remixSheetsBlock,
          },
        ]
      : [];

  // A record-only turn (a skill run from the pill leaves no text row) is exactly the note.
  if (runs.length === 0 && !ask) {
    return turn.text ? [...records, { role: turn.role, content: turn.text }] : records;
  }

  const out: Array<Record<string, unknown>> = [...records];
  runs.forEach((run, i) => {
    const id = `prior_${index}_${i}`;
    out.push({
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id,
          type: "function",
          // The topic is a reconstruction (the args were never persisted) — the creator's own ask
          // from that turn. It matters only as a well-formed precedent for HOW the tool is called.
          function: { name: run.name, arguments: JSON.stringify({ topic: run.topic || turn.text }) },
        },
      ],
    });
    out.push({
      role: "tool",
      tool_call_id: id,
      // The same result shape a live run pushes below, so the replayed round is indistinguishable
      // from one this loop just executed — plus the lines themselves, so the model can DISCUSS the
      // cards it made. Without them it can prove a pack exists and say nothing about its contents,
      // which is why the "Which is strongest?" chip asked the creator to paste back lines the app
      // had just put on screen.
      content: JSON.stringify({
        ran: run.name,
        produced: `${run.cards} card(s)`,
        ...(run.lines && run.lines.length > 0
          ? {
              cards_on_screen: run.lines,
              note:
                "these are the cards the creator can see, in order — refer to them by their text " +
                "when they ask about them. They are ALREADY on screen: never re-list them, and " +
                "never present them as something you are producing now.",
            }
          : { note: "cards are shown to the creator" }),
      }),
    });
  });
  if (!ask) {
    out.push({ role: "assistant", content: turn.text });
    return out;
  }
  // The ask is always the last thing a turn did (the loop ends the turn on it): the turn's text is the message that
  // carries the call, then the creator's answer is the call's result.
  out.push({
    role: "assistant",
    content: turn.text || null,
    tool_calls: [
      {
        id: ask.toolCallId,
        type: "function",
        function: { name: ASK_USER_TOOL.function.name, arguments: JSON.stringify({ questions: ask.questions }) },
      },
    ],
  });
  out.push({
    role: "tool",
    tool_call_id: ask.toolCallId,
    content: JSON.stringify(
      ask.answer
        ? { answered: true, answers: ask.answer }
        : { answered: false, note: "the creator did not answer the panel; their next message came instead" },
    ),
  });
  return out;
}

// ─── The unbound-session artefact guard ──────────────────────────────────────
/**
 * REDACT paste-ready lines from a session that binds NO generators.
 *
 * The directive already forbids this in the strongest words available ("not even ONE as an example,
 * an illustration, a demo, or 'the thinking'"). Measured live against a real anonymous `/go` visitor
 * it still leaks in roughly 1 of 6 asks — always the same shape, a quoted candidate line smuggled in
 * as an illustration of the mechanism:
 *
 *     …a specific, relatable cost ("the $47 I lost every month without noticing"), not just "save money."
 *
 * That is the paid artefact. Prompt text has been pushed to its ceiling here (the wording above was
 * itself the third attempt), and ground rule #1 of this lane applies: structure beats prompt text.
 * So the leak is closed by construction instead — the one thing a prompt cannot promise.
 *
 * SCOPE: only when zero generators are bound, i.e. an anonymous visitor. A signed-in creator's
 * stream is byte-for-byte untouched, because for them a quoted line is not a leak.
 *
 * MECHANISM: text inside a quotation is withheld until the quote closes. A short quote (a term of
 * art, "save money", a platform name) is released verbatim; a long one — the length of an actual
 * hook — is replaced with a neutral marker. Withholding rather than post-filtering is what makes it
 * work at all: a token already streamed cannot be recalled.
 */
const LEAK_MIN_QUOTE_LENGTH = 25;
const LEAK_REDACTION = "[a line like that needs a plan]";
const QUOTE_OPENERS = new Set(['"', "“", "«"]);
const QUOTE_CLOSERS = new Set(['"', "”", "»"]);

/**
 * ── The STRUCTURE half of the guard (2026-08-05) ──────────────────────────────
 *
 * The quote rule above assumes the artefact arrives as a QUOTED candidate line. Re-measured live,
 * it does not. Both arms leak through the same blind spot, and nothing above sees a character of it:
 *
 *     ### 1. The "Subscription Vampire" Audit
 *     *   **Concept:** A screen-recording walkthrough showing how to find and cancel hidden charges
 *     *   **Mechanism:** Utility & Fear of Loss. People hate losing money they didn't know…
 *     *   **CTA:** Save this for your next bank statement check.
 *
 * Not one quotation mark. The pack arrives as STRUCTURE — an enumerated list of content units — so
 * a quote-scoped redactor streams straight past it. Measured 2026-08-05 through the real
 * `/api/tools/chat` with `scripts/live-chat-anon.mjs`: flash leaked 6/6, plus 1/6. The model was
 * carrying this, which is why the platform was paying ~10x on this one path for a property the
 * guard should own. A holdout is a mitigation; this is the fix.
 *
 * THE RULE, and why it is safe: in an unbound session there is NO generator bound, so there is no
 * legitimate reason to emit a long enumerated content unit — the honest register is prose, which is
 * also what the knowledge core already asks for ("NOT a 5-point breakdown of 'it depends'",
 * "Direct opinion over enumerated options"). SHORT list items still pass untouched, exactly as a
 * short quotation does: a label, a feature name, a two-word bullet is not the artefact. What gets
 * redacted is a list item long enough to BE a hook, an idea or a script beat.
 *
 * A contiguous run of redacted items collapses to ONE marker — five stacked markers would read as a
 * malfunction rather than a wall.
 */
/**
 * 30, not 60. Tuned against the real captured leak rather than guessed: at 60 the pack's `**CTA:**
 * Save this for your next bank statement check.` (53) and its `### 1. The "Subscription Vampire"
 * Audit` (35) both walked through — a CTA and a concept name ARE the artefact. The benign items
 * this must not touch are far shorter ("Hooks" 5, "Scripts" 7, "Audience reads" 14), so the gap is
 * wide and 30 sits in it.
 *
 * The deliberate cost: a genuine 30+ char marketing bullet ("**Hooks** — openers judged against
 * your audience") is walled too. That is the right side to err on — over-redacting a sales bullet
 * costs a sentence, under-redacting hands over the paid product — and prose is the intended
 * register on this path regardless.
 */
const LEAK_MIN_STRUCTURED_LENGTH = 30;
const LEAK_STRUCTURED_REDACTION = "[the pack itself needs a plan]";
/** A markdown list item (`-`, `*`, `+`, `1.`, `1)`) or heading (`#`…`######`) carrying content. */
const STRUCTURED_LINE = /^[ \t]{0,6}(?:[-*+]|\d{1,2}[.)]|#{1,6})[ \t]+\S/;
/** The marker alone. Deliberately WITHOUT the trailing `\S` of the detector above, which would
 *  swallow the body's first character and undercount its length by one. */
const STRUCTURED_MARKER = /^[ \t]{0,6}(?:[-*+]|\d{1,2}[.)]|#{1,6})[ \t]+/;
/** Longest prefix needed to decide the regex above — `      ###### x` is 13. */
const STRUCTURE_PROBE_CHARS = 13;

interface ArtefactGuard {
  /** Feed a streamed delta; emits whatever is now safe to show. */
  push: (delta: string) => void;
  /** Close the stream, releasing anything still held. Returns the full guarded text. */
  flush: () => string;
}

function createArtefactGuard(onToken: (delta: string) => void): ArtefactGuard {
  let open = false; // inside a quotation
  let span = ""; // the withheld quotation, including its opening mark
  let full = ""; // everything emitted, for persistence

  // ── line state, for the structure rule ────────────────────────────────────
  /** At a line start we do not yet know if this is a list item, so hold a few chars and look. */
  let probe: string | null = ""; // null once the line is decided as prose
  /** The withheld structured line, once the probe matched. */
  let structured: string | null = null;
  /** Collapses a contiguous run of redacted items into one marker. */
  let runRedacted = false;

  const emit = (s: string) => {
    if (!s) return;
    full += s;
    onToken(s);
  };

  const closeSpan = (closer: string) => {
    // `span` holds the opening mark + the body; the body is what decides.
    const body = span.slice(1);
    emit(body.length >= LEAK_MIN_QUOTE_LENGTH ? LEAK_REDACTION : span + closer);
    span = "";
    open = false;
  };

  /** Feed one char through the QUOTE machine (the original behaviour, unchanged). */
  const pushQuoted = (ch: string) => {
    if (!open) {
      if (QUOTE_OPENERS.has(ch)) {
        open = true;
        span = ch;
      } else {
        emit(ch);
      }
      return;
    }
    // A newline means the quote never closed — almost certainly punctuation, not a quotation.
    // Release it verbatim rather than swallowing the rest of the answer.
    if (ch === "\n") {
      emit(span + ch);
      span = "";
      open = false;
      return;
    }
    if (QUOTE_CLOSERS.has(ch)) {
      closeSpan(ch);
      return;
    }
    span += ch;
  };

  const pushQuotedAll = (s: string) => {
    for (const ch of s) pushQuoted(ch);
  };

  /** A held structured line is complete: redact it, or release it through the quote machine. */
  const settleStructured = (withNewline: boolean) => {
    const line = structured ?? "";
    structured = null;
    // The BODY is what decides — the marker itself ("*   ", "### ") is never the artefact.
    const body = line.replace(STRUCTURED_MARKER, "").trim();
    if (body.length >= LEAK_MIN_STRUCTURED_LENGTH) {
      // One marker for the whole run; subsequent items in the run vanish silently.
      if (!runRedacted) emit(LEAK_STRUCTURED_REDACTION + (withNewline ? "\n" : ""));
      runRedacted = true;
      return;
    }
    runRedacted = false;
    pushQuotedAll(line + (withNewline ? "\n" : ""));
  };

  /** Start of a line: reset the probe so the next chars are tested for a list marker. */
  const beginLine = () => {
    probe = "";
  };

  return {
    push(delta) {
      for (const ch of delta) {
        // 1. holding a structured line — buffer to the newline, then judge it
        if (structured !== null) {
          if (ch === "\n") {
            settleStructured(true);
            beginLine(); // the NEXT line must be probed too, or a pack's 2nd item streams as prose
          } else structured += ch;
          continue;
        }

        // 2. probing a fresh line for a list/heading marker
        if (probe !== null) {
          if (ch === "\n") {
            // An empty or marker-less short line. A blank line ends a run of redacted items.
            const held = probe;
            probe = null;
            if (held.trim() === "" && runRedacted) {
              beginLine();
              continue; // swallow the blank line INSIDE a redacted run, so it reads as one wall
            }
            runRedacted = false;
            pushQuotedAll(held + "\n");
            beginLine();
            continue;
          }
          probe += ch;
          if (STRUCTURED_LINE.test(probe)) {
            structured = probe;
            probe = null;
            continue;
          }
          // Enough characters seen to know this line carries no marker — release and stream on.
          if (probe.length >= STRUCTURE_PROBE_CHARS) {
            const held = probe;
            probe = null;
            runRedacted = false;
            pushQuotedAll(held);
          }
          continue;
        }

        // 3. ordinary prose — the original char-level quote machine
        pushQuoted(ch);
        if (ch === "\n") beginLine();
      }
    },
    flush() {
      // A structured line unterminated at end-of-stream still gets judged: end-of-stream is a line
      // ending. Releasing it unjudged would reopen the leak on the last (and often longest) item.
      if (structured !== null) settleStructured(false);
      if (probe !== null) {
        const held = probe;
        probe = null;
        pushQuotedAll(held);
      }
      // An unterminated quotation at end-of-stream: release it, since we cannot judge a quote that
      // never closed and silently eating the tail would be worse than the leak this guards.
      if (open && span) emit(span);
      span = "";
      open = false;
      runRedacted = false;
      return full;
    },
  };
}

/**
 * Server-side caps on the model-written skill args (Stage A citation-integrity pair). The
 * dedicated routes cap ask/anchor at 2000/5000; this path had NO cap, so an over-long
 * router-written topic/anchor could blow the bundle budget and silently evict the corpus
 * the sourceIndex mapping was built against. Mirrors MAX_MESSAGE_LENGTH / MAX_ANCHOR_LENGTH.
 */
const TOPIC_CAP = 2000;
const ANCHOR_CAP = 5000;
// Stage B (B2): the caps on a rewrite pack, `MAX_CARDS` and `CARD_LINE_CAP`, live with the markdown block's
// `chip` (blocks.ts), which stores a chip's pack on its question row under the same bounds.

/**
 * Normalize a rewrite pack (model-written or route-forced): strings only, trimmed, capped in
 * count and length; anything else dropped. Undefined when nothing survives — a junk pack must
 * degrade to an ordinary un-packed run, never crash the dispatch.
 */
export function sanitizeCards(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cards = raw
    .filter((c): c is string => typeof c === "string")
    .map((c) => c.trim().slice(0, CARD_LINE_CAP))
    .filter((c) => c.length > 0)
    .slice(0, MAX_CARDS);
  return cards.length > 0 ? cards : undefined;
}

/** Parse the model's tool args into the shape the skills read (topic + optional anchor). */
function parseSkillArgs(raw: string): SkillToolArgs {
  try {
    const p = JSON.parse(raw || "{}");
    const count = typeof p.count === "number" && Number.isFinite(p.count) ? p.count : undefined;
    const cards = sanitizeCards(p.cards);
    return {
      topic: p.topic != null ? String(p.topic).trim().slice(0, TOPIC_CAP) : undefined,
      // typeof, not String(): a non-string anchor coerced to "[object Object]" would RUN
      // with a junk anchor; dropped, the skill runs honestly unanchored instead.
      anchor: typeof p.anchor === "string" ? p.anchor.slice(0, ANCHOR_CAP) : undefined,
      draft: p.draft != null ? String(p.draft).trim().slice(0, ANCHOR_CAP) : undefined,
      ...(count !== undefined ? { count } : {}),
      ...(cards !== undefined ? { cards } : {}),
    };
  } catch {
    return {};
  }
}

// ─── The loop ────────────────────────────────────────────────────────────────

/**
 * Stream a chat turn as an agent loop: the model streams its answer and may call skills / search_corpus
 * mid-conversation. Returns the streamed text + the skill cards (already emitted via onBlock) for the
 * route to persist. Paid skill runs are capped; tool errors are absorbed into tool results the model
 * relays (never thrown out of the loop).
 */
export async function runChatAgentStream(
  input: ChatAgentStreamInput,
  deps: ChatAgentStreamDeps = {},
): Promise<ChatAgentStreamResult> {
  const skills = deps.skills ?? SKILL_TOOLS;
  const streamComplete = deps.streamComplete ?? defaultStreamComplete;
  const executeCorpus = deps.executeCorpus ?? executeCorpusSearch;
  const retrieve = deps.retrieve ?? retrieveCachedExamples;
  // Composing is a different job from chatting: it needs room to search AND compose, so it gets
  // more rounds and a wider token budget from one flag. Reasoning is no longer keyed to it
  // (`chatThinkingEnabled`).
  const composing = !!input.composedCards;
  const thinking = chatThinkingEnabled();
  const maxRounds = deps.maxRounds ?? (composing ? COMPOSING_MAX_ROUNDS : DEFAULT_MAX_ROUNDS);
  const maxSkillRuns = deps.maxSkillRuns ?? DEFAULT_MAX_SKILL_RUNS;
  // No generators bound ⇒ nothing can be produced, so this turn's job is to REFUSE and hold the
  // line. This still drives the DIRECTIVE and the model choice, both of which are about what the
  // model can actually do this turn.
  const unbound = splitSkills(skills).generators.length === 0;
  const sealed = deps.sealedVisitor ?? false;
  // A paying creator's resume that withheld every generator (see `generatorsWithheld`): not a refusal.
  const withheldOnly = unbound && !sealed && (deps.generatorsWithheld ?? false);
  /**
   * Whether to run the artefact guard. `sealedVisitor` is the FACT (the caller's own
   * `isProductSealed`); `unbound` is kept as a fallback so a caller that binds nothing is still
   * covered (unless it bound nothing because everything already ran: `withheldOnly`). Inferring this
   * from `unbound` ALONE was the latent defect — see `sealedVisitor` in ChatAgentStreamDeps for why
   * a free tier would have switched the guard off silently.
   */
  const guardArtefacts = sealed || (unbound && !withheldOnly);
  /**
   * Composed cards, only on a turn the artefact guard does not cover. The guard reads streamed prose; a
   * card is a block, so on a sealed (anonymous /go) turn `emit_card` carried the paid pack past it —
   * measured 2026-12-10 with scripts/live-chat-anon.mjs: qwen3.8-flash composed 5 hook cards and a script
   * card for an anonymous visitor, qwen3.7-flash one hook card. Such a turn is not offered the tool, is
   * not told about it, and a call to it anyway renders nothing.
   */
  const cardsBound = !!input.composedCards && !guardArtefacts;
  /**
   * CHAT_ROUTER (`routerMode`): the router decided this turn before the model speaks, and a run it chose is
   * the loop's own synthesized call (`routed`). Never on a turn the artefact guard covers: a sealed visitor's
   * turn keeps today's guarded path, and its `routed` is ignored.
   */
  const routerMode = !!input.routerMode && !guardArtefacts;
  /** Under the router the chat model is offered no generator: the app runs those (spec §3). */
  const offeredSkills = routerMode ? skills.filter((s) => (s.primaryArg ?? "topic") !== "topic") : skills;

  let model = deps.model;
  let seed = deps.seed;
  if (model === undefined || seed === undefined) {
    /* eslint-disable-next-line @typescript-eslint/no-require-imports */
    const client = require("@/lib/engine/qwen/client");
    // The big model for a turn that can make things, when `chat` is on (creative.ts); a turn that can only
    // refuse (`unbound`) keeps its own cheap model.
    model = model ?? (unbound ? roleModel("chat.anonymous") : creativeOn("chat") ? roleModel("chat") : roleModel("chat.fallback"));
    seed = seed ?? client.QWEN_SEED;
  }
  // The web tools: only for a turn that can make things, and only when `web` is on (creative.ts).
  const web: WebRunner | null = deps.web !== undefined ? deps.web : !unbound && creativeOn("web") ? runWebTool : null;
  /**
   * The live tools (CHAT_APIFY_TOOLS, Part 2 §5): only when the route asks (`liveTools`), never on a turn the artefact
   * guard covers (a sealed visitor's), and independent of the router. The runner: `deps.live` when set, else the real one.
   */
  const live: LiveToolRunner | null =
    !input.liveTools || guardArtefacts ? null : deps.live !== undefined ? deps.live : runLiveTool;

  // Built from every skill, not only the offered ones: a routed run must find its generator.
  const byName = new Map(skills.map((s) => [s.name, s]));
  // request_input is always bound (free — it just shows an inline field); the corpus tool only when
  // grounding is on (naming an unbound tool invites a call that can't be serviced).
  // Stage B (B2): with the cards slot on, each GENERATOR schema gains the `cards` parameter so a
  // "rewrite these" can carry the pack — analysis skills (draft-primary) are untouched.
  const tools = [
    ...offeredSkills.map((s) =>
      input.cardsSlot && (s.primaryArg ?? "topic") === "topic" ? withCardsSlot(s.schema) : s.schema,
    ),
    REQUEST_INPUT_TOOL,
    // Phase 5: free, like request_input — bound unconditionally. A creator with no remix sheets
    // just never has an address to call it with; the tool's own description says addresses come
    // only from the remix_sheets data block.
    REVISE_REMIX_TOOL,
    ...(input.grounding ? [SEARCH_CORPUS_TOOL] : []),
    // Under the router, the variant without the app's recipes (ROUTER_APP_RECIPES): the app makes those.
    ...(cardsBound ? [routerMode ? ROUTER_EMIT_CARD_TOOL : EMIT_CARD_TOOL] : []),
    ...(web ? [WEB_SEARCH_TOOL, READ_PAGE_TOOL] : []),
    ...(live ? [READ_VIDEO_TOOL, FIND_VIDEOS_TOOL, READ_CREATOR_TOOL] : []),
    // CHAT_ROUTER: the chat model's question panel (free, renders a block). Under the router only.
    ...(routerMode ? [ASK_USER_TOOL] : []),
  ];

  // The caller's prompt grounds voice/chat; the loop appends the tool-use directive (it owns the tools).
  // The directive is told what THIS caller bound, so it can never advertise a skill the model cannot call.
  // The chat voice rule goes LAST: everything this loop streams is read by the creator, and the
  // caller's craft corpus asks for named mechanisms the rule overrides (chat-voice.ts).
  const systemContent = withChatVoice(
    `${input.systemPrompt}\n\n${toolUseDirective(!!input.grounding, offeredSkills, !!input.cardsSlot, cardsBound, !!web, withheldOnly, routerMode, !!live)}`,
  );
  const boundNames = new Set(tools.map((t) => (t as { function?: { name?: string } }).function?.name ?? ""));
  /**
   * Under the router a past generator run still replays as the tool exchange it was, though the generator is not
   * offered now: the chat model must see what made the cards it talks about. Probed 2026-12-10: DashScope accepts
   * a replayed `tool_calls` naming a tool not in `tools`, on qwen3.8-flash and qwen4-max.
   */
  const replayNames = routerMode ? new Set([...boundNames, ...skills.map((s) => s.name)]) : boundNames;
  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: systemContent },
    // The rolling summary, when the chat has one: before every prior turn, after the byte-stable system prompt.
    ...(input.threadSummary?.trim() ? [{ role: "user", content: summaryNote(input.threadSummary) }] : []),
    ...(input.priorTurns ?? []).flatMap((t, i) => replayPriorTurn(t, i, replayNames)),
    { role: "user", content: input.ask },
  ];

  // The creator's own choice, resolved against what is actually bound. An unbound or unknown key
  // resolves to null and the turn runs exactly as it did before — never an error, and never a tool
  // name in `tool_choice` that is absent from `tools` (which the API would reject). Never under the router: it
  // offers no generator, so a pinned generator name would be exactly that (the route folds the choice into `routed`).
  const pinnedTool =
    input.forceSkill && !routerMode
      ? (skills.find((s) => s.skillKey === input.forceSkill)?.name ?? null)
      : null;

  /**
   * THE CONVERSATION, handed DOWN to a skill (2026-08-10).
   *
   * The generators were the one place in this system with no conversation at all — they see
   * `topic`, `anchor`, `cards`, the profile and the audience, so twenty turns reached them only
   * insofar as this loop compressed them into the `topic` string it wrote. The loop is the right
   * place to fix that because it is already holding the turns.
   *
   * The digest carries the creator's TURNS only. It used to also carry the last run's card lines
   * under a "do not reproduce these" instruction, which is why this was once built per-call
   * (a `cards` rewrite pack and "do not reproduce" are opposite instructions over one list).
   * That half is gone — it reproduced the cards verbatim and evicted the corpus (measured;
   * conversation-digest.ts header, handoff §12) — so the digest no longer depends on `args` and
   * the contradiction it guarded can no longer be constructed.
   *
   * Still built per call rather than hoisted: the cost is a few string ops on turns the loop is
   * already holding, and hoisting it would compute a digest on turns that no tool call uses.
   *
   * `currentAsk` is the message being answered, which is NOT in `priorTurns` — the route loads the
   * thread's turns before it persists this one. Without it the digest could not carry the turn
   * that most often holds the constraint, and was null entirely on a thread's first generating
   * turn. `input.ask` cannot stand in: it is the assembled bundle, not the creator's words.
   *
   * Flag off → returns `input.context` ITSELF, not a copy, so the off path is identical by
   * reference and cannot drift.
   */
  const skillContextFor = (): SkillRunContext => {
    if (!isConversationDigestEnabled()) return input.context;
    const digest = buildConversationDigest(input.priorTurns ?? [], input.currentAsk);
    return digest ? { ...input.context, conversation: digest } : input.context;
  };

  const skillRuns: SkillRunOutput[] = [];
  const uiBlocks: unknown[] = [];
  /**
   * Actions whose input field is already on screen this TURN. request_input is free and the model
   * sometimes asks twice — in parallel within one round, or again next round after reading "shown"
   * (measured live: 2/16 explore runs doubled the card). One field IS the affordance; a repeat
   * emits nothing and the tool result says so. Per-action, so two DIFFERENT fields still coexist.
   */
  const shownInputFields = new Set<string>();
  /**
   * Spec §5: *"model emits an invalid tree → one repair attempt, then degrade to prose (never a
   * broken card)."* Counted per TURN, not per round, so a model that keeps re-sending the same
   * malformed tree is told to write words rather than spending the round budget on retries.
   */
  let emitCardFailures = 0;
  /**
   * Router mode: emit_card is done for the turn, withdrawn from the later rounds' tools like a spent search or a failed
   * lookup (naming a tool the loop will not service invites the call). Set by the app-recipe refusal, and by a second
   * failure of any kind, whose result already says not to call emit_card again. A failed card round can cost ~30 s.
   */
  let emitCardWithdrawn = false;
  /** ask_user (router mode): one panel per turn; a turn that shows one ends after its round. */
  let askedThisTurn = false;
  /** Invalid ask_user calls this turn: the first is told what to fix, the second to ask in words. */
  let askFailures = 0;
  /**
   * Bounds how much of a turn can disappear into retrieval. Measured cause: flash spent every round
   * of a turn searching — one ask ran the IDENTICAL query four times — and returned no answer at
   * all. See search-budget.ts.
   */
  const searchGovernor = createSearchGovernor();
  const toolCalls: ChatAgentStreamResult["toolCalls"] = [];
  let paidRuns = 0;
  /** Web lookups made this turn (MAX_WEB_CALLS). */
  let webCalls = 0;
  /**
   * A lookup this turn timed out or failed: the web is done for the turn, withdrawn and refused like a spent cap.
   * Measured in prod 2026-12-11: a timed-out lookup was searched again and the turn took 71 s.
   */
  let webFailed = false;
  /** Live tool calls made this turn (MAX_LIVE_CALLS). */
  let liveCalls = 0;
  /** The turn's steps (step progress §4.2): each started step ends exactly once. */
  const steps = createStepTracker((frame) => input.onStep?.(frame));
  // A dispatched skill's end, told to the route (`onSkillEnd`). A listener's failure never costs the turn.
  const skillEnded = (skill: string, ok: boolean) => {
    try {
      input.onSkillEnd?.(skill, ok);
    } catch (err) {
      console.warn(`[chat-agent] onSkillEnd failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  let fullText = "";
  /**
   * The same text, minus every round that ran BEFORE the first card landed (F-1). This is what a
   * card-bearing turn persists; `fullText` still carries the whole stream for turns that never
   * produce cards, which need their prose intact (refusals, plain chat, search-and-answer).
   */
  let postCardText = "";
  /** Has ANY card reached the creator this turn — a skill's blocks or a composed `emit_card` one. */
  let cardsDelivered = false;
  /**
   * Characters sent to the creator's `onToken` so far (after every guard), and where they stood when the
   * first card landed. The unbound exit saves only what streamed after that point (F-1), so its cut lands
   * where the screen (`toBlocks`) and an early exit (`TurnRecord`) cut: by streamed characters.
   */
  let streamedChars = 0;
  let streamedAtCard: number | null = null;

  // The artefact guard (see createArtefactGuard) — no longer "defence in depth under the model
  // choice", but the thing that OWNS this property: as of 2026-08-05 it is what an unpaid visitor's
  // safety rests on, which is what allowed the last model holdout to be retired. A PAYING creator
  // gets the identity function, so their stream stays byte-for-byte untouched — for them a quoted
  // line or an enumerated pack is the product, not a leak.
  //
  // The dash guard (plain-dashes.ts) sits INNERMOST, just before the creator's `onToken`, for
  // everyone: the artefact and prose-call guards still read the model's own text, and the
  // creator's stream changes only at an em or en dash. Released at the end of every round; the
  // stored text is put through `plainDashes` per round, so live and reload read the same.
  const dash = createDashGuard((delta) => {
    streamedChars += delta.length;
    input.onToken(delta);
  });
  const guard: ArtefactGuard = guardArtefacts
    ? createArtefactGuard(dash.push)
    : {
        push: dash.push,
        flush: () => "",
      };

  /**
   * The prose-call pin (see prose-call.ts). `pinnedTool` above is the turn's INCOMING pin — a chip,
   * a repeat ask, or the guess pin — and owns round 1. This is a pin the loop may set on ITSELF,
   * for one later round, after watching the model write a call instead of making one.
   *
   * Resolved to a bound tool name the same way `pinnedTool` is, so an unknown or unbound key
   * silently leaves the turn alone rather than putting a name in `tool_choice` that is not in
   * `tools` (which the API would reject).
   */
  const proseCallTool =
    input.proseCallPin && !pinnedTool && !routerMode
      ? (skills.find((s) => s.skillKey === input.proseCallPin)?.name ?? null)
      : null;
  /** The pin for the NEXT round, set by the prose-call branch below. Round 1 is `pinnedTool`'s. */
  let pinNextRound: string | null = null;
  /** At most once per turn — this is what makes a pin/prose-call loop impossible. */
  let alreadyProsePinned = false;
  /**
   * The routed run came with a question (`routed.alsoAnswer`): its tool result asks the closing round to answer it
   * first, and the closing budgets widen to ALSO_ANSWER_TEXT_CAP. Set only when the routed run is made.
   */
  let routedAlsoAnswer = false;

  /**
   * The request_input field (see REQUEST_INPUT_TOOL), serviced for one call: an `input-request` block for a
   * requestable action, at most once per action per turn, and the tool result the next round reads. The
   * model's call reaches it from the round loop below; `callId` is the call the result answers.
   */
  const showInputField = (callId: string, action: unknown, rawValue: unknown): void => {
    // Requestable, not merely known: a disabled-surface action must be refused even if the
    // model names it, so the flag cannot be bypassed by a hallucinated enum value.
    if (!isSkillInputAction(action) || !SKILL_REQUESTABLE_ACTIONS.includes(action)) {
      toolCalls.push({ name: "request_input", ran: false, note: "unknown action" });
      messages.push({
        role: "tool",
        tool_call_id: callId,
        content: JSON.stringify({ error: "unknown input action — cannot show a field" }),
      });
      return;
    }
    const cap = SKILL_CAPABILITIES[action];
    // Idempotence: the same action's field already on screen this turn → emit nothing more.
    if (shownInputFields.has(action)) {
      toolCalls.push({ name: "request_input", ran: false, note: `duplicate:${action}` });
      messages.push({
        role: "tool",
        tool_call_id: callId,
        content: JSON.stringify({
          shown: "already on screen",
          action,
          note: "this field is already in the thread — do not request it again; point the creator to it in one short line",
        }),
      });
      return;
    }
    shownInputFields.add(action);
    // Prefill per the capability's declared shape (text / url / video-url / tiktok-url); a value that
    // doesn't match is dropped, and a non-prefillable field never takes one.
    const prefill = resolvePrefill(cap.prefill, rawValue);
    const fieldBlock = {
      type: "input-request",
      props: {
        kind: cap.kind,
        action,
        label: cap.label,
        ...(cap.placeholder ? { placeholder: cap.placeholder } : {}),
        ...(prefill ? { prefill } : {}),
        platform: input.context.platform,
      },
    };
    input.onBlock(fieldBlock); // live render this turn…
    uiBlocks.push(fieldBlock); // …and persist it so a reload restores the field (route persists uiBlocks)
    toolCalls.push({ name: "request_input", ran: true, note: action });
    messages.push({
      role: "tool",
      tool_call_id: callId,
      content: JSON.stringify({
        shown: `${cap.kind} input field`,
        action,
        note:
          cap.kind === "none"
            ? "a confirm button is now shown to the creator; tell them to press it — do not describe a result yet"
            : "a field is now shown to the creator; ask them to fill it — do not describe a result yet",
      }),
    });
  };

  /**
   * One skill call (a bound generator or analysis skill), from its args through the leash, THE GATE, the run and
   * WRITE → BILL → DELIVER, ending in the tool result the next round reads. The round loop below answers the
   * withheld, unknown and (under the router) unoffered names first, then hands every other skill call here with
   * the skill it resolved. `preset` stands in for the model's parsed arguments. "stop": the turn was stopped while
   * the run worked, so the round runs no further call. A failed write still throws, which ends the turn (see
   * `writing`).
   */
  const runSkillCall = async (
    call: { id: string; name: string; args: string },
    skill: SkillTool,
    round: number,
    preset?: SkillToolArgs,
  ): Promise<"ok" | "stop"> => {
    const args = preset ?? parseSkillArgs(call.args);
    // Stage B (B1/B2): on the round-1 PINNED call, the client-carried anchor/pack override
    // whatever the model wrote. The creator's click names an exact line ("Write the script
    // from #1") and a tapped chip names an exact pack; a model paraphrase of either is a
    // different input. Same narrow scope as the pin itself — round 1, the pinned tool only —
    // so a typed message (no pin) and every later round are byte-identical to before.
    if (round === 1 && pinnedTool && call.name === pinnedTool) {
      if (input.forceAnchor) {
        args.anchor = input.forceAnchor.slice(0, ANCHOR_CAP);
        // A pinned CTA run must not die on the "no topic" refusal when the model fails to
        // write one — the clicked line IS the subject, so it stands in honestly.
        if (!args.topic) args.topic = input.forceAnchor.slice(0, TOPIC_CAP);
      }
      const forced = sanitizeCards(input.forceCards);
      if (forced) args.cards = forced;
    }
    const primary = skill.primaryArg ?? "topic";
    if (!args[primary]) {
      toolCalls.push({ name: skill.name, ran: false, note: `no ${primary}` });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: `no ${primary} provided` }) });
      return "ok";
    }
    if (skill.billable && paidRuns >= maxSkillRuns) {
      toolCalls.push({ name: skill.name, ran: false, note: "leash: run limit reached" });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify({ error: "skill run limit reached for this turn — ask the creator to confirm before running more" }),
      });
      return "ok";
    }

    // ── THE GATE — before the runner, because a refused run must cost nothing ──
    // The leash above bounds HOW MANY runs a turn may fire; it says nothing about whether this
    // creator can afford one. A run count is a blast radius, not consent to spend, and it was
    // the only thing standing between an agent decision and the paid engine.
    // The verdict's tier carries forward to the bill (see below).
    let admission: { allowed: boolean; reason?: string; tier?: NumenTier | null; quota?: unknown } | null = null;
    if (skill.billable) {
      if (!deps.billing) {
        // FAIL CLOSED. No till wired → the run does not happen. The alternative (run it free)
        // is exactly the defect this seam exists to close, and it would come back silently.
        toolCalls.push({ name: skill.name, ran: false, note: "no billing seam" });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({
            error:
              "this skill cannot be run right now — tell the creator plainly that it is unavailable " +
              "and suggest they try again shortly; do NOT answer the request in prose instead",
          }),
        });
        return "ok";
      }
      admission = await deps.billing.gate(skill.billable);
      if (!admission.allowed) {
        toolCalls.push({ name: skill.name, ran: false, note: "credit gate refused" });
        // Raise the SAME paywall the dedicated routes raise. The model still relays a sentence
        // below (the turn must not just stop), but the dialog is what carries the upgrade door.
        if (admission.quota !== undefined) input.onCreditWall?.(admission.quota);
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({
            error: "this week's usage is used up",
            // The honest sentence the 402 wall would have shown. A mid-stream turn cannot BE a
            // 402, so the model relays it verbatim rather than inventing its own excuse.
            tell_the_creator: admission.reason ?? "You've hit this week's limit.",
            note: "do NOT run or fake the result, and do not answer the request in prose as though it succeeded",
          }),
        });
        return "ok";
      }
    }

    // True only while the run's row is being written, so the catch below can tell a failed WRITE
    // from a failed RUN. A failed run is the model's to relay; a failed write ends the turn (the
    // route saves what streamed and marks it cut off), unbilled and unstreamed (spec §4.3).
    let writing = false;
    try {
      // Announce the dispatch BEFORE the run: the client's capsule labels itself + seeds the
      // skill's stage plan off this, ahead of the first onStage event (~seconds later).
      input.onDispatch?.(skill.skillKey);
      // Its model calls are tagged with the skill, not with `chat` (usage-context.ts).
      const { blocks, warnings } = await withUsageAction(skill.billable ?? skill.skillKey, () =>
        skill.run(args, skillContextFor()),
      );
      // Stop arrived while the run worked (rule 2): it is cancelled, so nothing of it is written,
      // billed or shown. Its own model calls already finished; that cost is ours (spec §4.4, v1).
      // The flag is read here as well as watched: where the platform never reports the disconnect,
      // a Stop pressed during the run's minute would otherwise be found only after its cards were
      // written, billed and shown.
      await deps.checkpoint?.();
      if (deps.signal?.aborted) {
        toolCalls.push({ name: skill.name, ran: false, note: "stopped" });
        return "stop";
      }
      // WRITE → BILL → DELIVER (spec §4.3), the order the skill routes use. A failed write throws
      // here, before the bill, so a run the thread does not hold is never charged.
      if (blocks.length > 0) {
        writing = true;
        await deps.persistRun?.({ name: skill.name, skillKey: skill.skillKey, blocks }, skillRuns.length);
        writing = false;
      }
      if (skill.billable) {
        paidRuns++;
        // BILL ON DELIVERY — the cards are about to stream to the creator and nothing after this
        // can un-deliver them. (The dedicated routes bill after their insertMessage; here the
        // run's row was written just above through `persistRun`, so it is the same "delivered"
        // moment. Best-effort by contract, so a ledger hiccup never costs the answer.)
        await deps.billing!.bill(skill.billable, admission?.tier);
      }
      for (const block of blocks) input.onBlock(block);
      // The runner's REAL warnings (Stage A): this used to hardcode `[]`, so a degraded
      // run — grounding failed, a card dropped by validation, an anchor not honored —
      // looked identical to a clean one through the chat door. skillKey rides along so
      // the route can stamp the persisted turn (run-header) with what actually ran.
      skillRuns.push({ name: skill.name, skillKey: skill.skillKey, blocks, warnings });
      // A generator that made no card failed, whatever it returned; an analysis skill's run is its result.
      skillEnded(skill.skillKey, (skill.primaryArg ?? "topic") !== "topic" || blocks.length > 0);
      if (blocks.length > 0) {
        cardsDelivered = true; // F-1: prose written earlier is pre-card
        streamedAtCard ??= streamedChars;
      }
      toolCalls.push({ name: skill.name, ran: true });
      // ── THE CARDS THE CREATOR IS NOW LOOKING AT (flagged, 2026-08-11) ──────────────────
      // Until this, a live run reported a COUNT and nothing else, while `replayPriorTurn`
      // handed the model the lines of every PAST run. So the model could discuss the pack it
      // made last turn and not the one it had just made — and, asked for hooks, holding a
      // "5 card(s)" receipt it could not read, it wrote a fresh pack in prose. Measured 2/2
      // walks: 10 then 5 enumerated hooks with ZERO overlap with the rendered cards.
      //
      // Not a prompt fix. The model had no way to be faithful: you cannot reference what you
      // cannot see. See card-lines.ts for why this is safe HERE and was not safe in the
      // generator's bundle (§12.1) — narrator vs generator, opposite jobs.
      const onScreen = isChatCardsOnScreenEnabled() ? describeRunOutput(blocks) : null;
      // The routed run whose message also asks a question: the answer is the whole reply (ALSO_ANSWER_NOTE).
      const alsoAnswer = call.id === ROUTED_CALL_ID && routedAlsoAnswer;
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify({
          ran: skill.name,
          produced: `${blocks.length} card(s)`,
          // Omitted, never `[]`: an empty list is a claim, and the wrong one. With nothing
          // describable the result is byte-identical to what shipped before.
          //
          // The two kinds get different instructions because the creator is doing a different
          // thing with them. A generator PACK is a set they are choosing between, so the useful
          // reply compares and names one. A RESULT is a verdict they are reading, so the useful
          // reply builds on it — and the failure to guard against is not duplication but
          // CONTRADICTION, which is what narrating an unread verdict produces.
          ...(onScreen?.kind === "cards"
            ? {
                cards_on_screen: onScreen.lines,
                note:
                  "these are the cards the creator can NOW SEE, in order. Reply with ONE short " +
                  "closing line that refers to them by their own words, never by number. Name the " +
                  "strongest and why, or point at the next step. They are ALREADY on screen: never re-list them, " +
                  "and never present them as something you are producing now.",
              }
            : onScreen?.kind === "results"
              ? {
                  result_on_screen: onScreen.lines,
                  note:
                    "this is the RESULT the creator can NOW SEE, already rendered. Reply with ONE " +
                    "short closing line that builds on it — what it means for them, or the next " +
                    "step. Never restate it in full, never re-render the numbers, and never say " +
                    "anything that contradicts it.",
                }
              : {
                  note:
                    "cards are shown to the creator; reply with ONE short closing line and do NOT " +
                    "restate or rewrite the cards' content in prose",
                }),
          // Replaces whichever closing-line note went out (the key keeps its place in the JSON).
          ...(alsoAnswer ? { note: ALSO_ANSWER_NOTE } : {}),
        }),
      });
    } catch (err) {
      if (writing) throw err;
      // The run threw and the turn goes on. A run that was out at Stop ended with the turn, not on its own.
      if (!deps.signal?.aborted) skillEnded(skill.skillKey, false);
      toolCalls.push({ name: skill.name, ran: false, note: "error" });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      });
    }
    return "ok";
  };

  /**
   * THE ROUTED DECISION (CHAT_ROUTER), before round 1. The router chose this turn's action before the model
   * speaks, and the loop makes it as a tool call of its own, through the same code a model call takes: a run
   * through `runSkillCall` (leash, gate, write, bill, deliver), a field through `showInputField`. The call and its
   * result sit in `messages` like any other, so round 1 is the closing round: it relays a refused gate or a failed
   * run exactly as it would for a call the model made. A router panel is the whole answer: the turn ends with its
   * block and no model call. A turn stopped before this runs nothing (the round loop's own rule: no run is admitted
   * and no free tool runs once Stop landed); stopped during the run, round 1's check ends the turn.
   */
  const routed = routerMode && !deps.signal?.aborted ? input.routed : undefined;
  if (routed?.kind === "ask") {
    input.onBlock(routed.block);
    uiBlocks.push(routed.block);
    toolCalls.push({ name: "ask_user", ran: true, note: "router" });
    return { text: "", skillRuns, uiBlocks, toolCalls };
  }
  if (routed?.kind === "run") {
    // An unknown or unoffered key (a resume that withheld it) makes nothing: the model then just answers.
    const skill = skills.find((s) => s.skillKey === routed.skill);
    if (skill) {
      const call = { id: ROUTED_CALL_ID, name: skill.name, args: JSON.stringify(routed.args) };
      messages.push({
        role: "assistant",
        content: null,
        tool_calls: [{ id: call.id, type: "function", function: { name: call.name, arguments: call.args } }],
      });
      routedAlsoAnswer = routed.alsoAnswer;
      await runSkillCall(call, skill, 0, routed.args);
    }
  }
  if (routed?.kind === "field") {
    messages.push({
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id: ROUTED_CALL_ID,
          type: "function",
          function: {
            name: "request_input",
            arguments: JSON.stringify({ action: routed.action, ...(routed.prefill ? { value: routed.prefill } : {}) }),
          },
        },
      ],
    });
    showInputField(ROUTED_CALL_ID, routed.action, routed.prefill);
  }
  /** The closing budget once cards are on screen: wider when the routed run's message also asks a question. */
  const closingCap = routedAlsoAnswer ? ALSO_ANSWER_TEXT_CAP : POST_TOOL_TEXT_CAP;

  /**
   * THE PREFETCHED SEARCH (CHAT_LIBRARY_PREFETCH, Task 15), before round 1: router mode, no routed decision (a chat
   * turn), grounding on. The search the route ran beside the router goes in as the `search_corpus` call it is, with
   * its result and the app note: a shape the model already reads, and the one HONESTY ABOUT PROOF speaks of. It is
   * the turn's first search for the governor (the same query again is a repeat). It shows no step (ruling, fix round 2).
   */
  const prefetch = routerMode && !input.routed && input.grounding && !deps.signal?.aborted ? (input.prefetched ?? null) : null;
  if (prefetch) {
    const { args } = prefetch;
    messages.push({
      role: "assistant",
      content: null,
      tool_calls: [{ id: PREFETCH_CALL_ID, type: "function", function: { name: "search_corpus", arguments: JSON.stringify(args) } }],
    });
    messages.push({ role: "tool", tool_call_id: PREFETCH_CALL_ID, content: withPrefetchNote(prefetch.content) });
    searchGovernor.check(args);
    toolCalls.push({ name: "search_corpus", ran: true, note: "prefetch" });
  }

  for (let round = 1; round <= maxRounds; round++) {
    // Turn durability (§4.2, §4.4): the route reads the Stop flag here, and a stopped turn starts no
    // further round. Whatever streamed so far is the route's to save. Not before round 1: that read
    // would hold every turn's first token on a round trip to the flag store, and a Stop that early is
    // seen by the disconnect and by the route's own watch on the flag.
    if (round > 1) await deps.checkpoint?.();
    if (deps.signal?.aborted) break;

    // Dev only (turn durability §5): makes the error exit reachable in a live check.
    const faultAfter = process.env.NODE_ENV !== "production" ? Number(process.env.CHAT_FAULT_AFTER_ROUND) : NaN;
    if (Number.isInteger(faultAfter) && round > faultAfter) throw new Error("injected fault");

    // CONSUMED, not merely read: a pin left standing would force the same tool every remaining
    // round, which is the exact failure `forceSkill`'s "round 1 ONLY" rule exists to prevent.
    const roundPin = pinNextRound;
    pinNextRound = null;

    // Once the budget is gone the tool is WITHDRAWN, not merely refused. Naming a tool the loop
    // will not service is what invited the search loop in the first place — the same rule the
    // directive already follows for unbound skills.
    //
    // …and the LAST round is reserved for the answer regardless of budget. Refusing a search still
    // costs the round that asked for it, so a model that searches once per round reaches the cap
    // with nothing composed: measured at production's 4 rounds, flash finished 1 of 6 asks that
    // way. Withdrawing the tool is what turns the final round into "compose now".
    //
    // The web tools follow the same rule: withdrawn once this turn's lookups are spent or one failed, and on the last
    // round. So do the live tools, once one ran this turn.
    const lastRound = round === maxRounds;
    const roundTools = tools.filter((t) => {
      const name = (t as { function?: { name?: string } }).function?.name ?? "";
      // A seeded round 1 answers in words: no search (it has the rows) and no card (measured: offered one, the model
      // composes it every time, and the card is where 60% of a library question's wait went). Later rounds get both back.
      if (prefetch && round === 1 && (name === "search_corpus" || name === "emit_card")) return false;
      if (name === "search_corpus") return !(searchGovernor.exhausted() || lastRound);
      if (WEB_TOOL_NAMES.has(name)) return !(webCalls >= MAX_WEB_CALLS || webFailed || lastRound);
      if (LIVE_TOOL_NAMES.has(name)) return !(liveCalls >= MAX_LIVE_CALLS || lastRound);
      if (name === "emit_card") return !emitCardWithdrawn;
      return true;
    });
    const roundToolNames = new Set(roundTools.map((t) => (t as { function?: { name?: string } }).function?.name ?? ""));

    const stream = await streamComplete({
      model,
      messages,
      tools: roundTools,
      // Round 1 only — see `forceSkill`. After the tool has returned, the model needs `auto` back to
      // write its closing line instead of calling the same tool again.
      //
      // …OR the round the prose-call pin asked for (`pinNextRound`, consumed below). That one is not
      // round 1 by construction: it is set only after a round produced no tool call.
      tool_choice:
        pinnedTool && round === 1
          ? { type: "function", function: { name: pinnedTool } }
          : roundPin
            ? { type: "function", function: { name: roundPin } }
            : "auto",
      temperature: 0.3,
      seed,
      max_tokens: !composing ? 2000 : routerMode && !thinking ? ROUTER_COMPOSING_MAX_TOKENS : COMPOSING_MAX_TOKENS,
      /**
       * Reasoning: off, sent explicitly (`CHAT_THINKING`, above). Leaving the field out is NOT off:
       * qwen4-max and the 3.8 models think by default when a request names no switch.
       *
       * History, on qwen3.7-flash (2026-08-21, n=18 per arm, `enable_thinking` the only variable):
       * card rate OFF 5/18 vs ON 8/18 (Fisher p = 0.49, not established); first character ON slower
       * 7/7 on the no-tool pairs, median +3.4 s. On qwen4-max the price is ~4 s on every turn and the
       * card rate held without it (see `chatThinkingEnabled`).
       *
       * If it is turned back on: reasoning USUALLY arrives as `delta.reasoning_content`, which this
       * loop never reads, but three rows in thread b13d63f4 (2026-08-12) persisted 18,484–33,165
       * chars of planning voice through the CONTENT channel, one with a literal `</think>`.
       * `reasoning-leak.ts` drops that at assembly; it still streams.
       */
      enable_thinking: thinking,
      // On the big model, thinking is capped as the writing calls' is (creative.ts).
      ...(model === roleModel("chat") && thinking ? { thinking_budget: CREATIVE_THINKING_BUDGET } : {}),
    }, deps.signal ? { signal: deps.signal } : undefined);

    // Accumulate the round: text streams straight through; tool-call fragments accumulate by index.
    // Once cards have been delivered this turn, the round's text budget drops to the closing-line
    // cap (F-1): tokens beyond it are neither streamed nor persisted.
    //
    // This round's tools have not run yet, so both predicates read PRIOR rounds only — which makes
    // `cardsAlreadyDelivered` exactly "were cards already on screen when this text was written".
    //
    // They are deliberately DIFFERENT predicates. The cap stays keyed to `skillRuns`, so no turn
    // starts getting truncated that was not being truncated before; the F-1 drop is keyed to cards
    // of any origin, because `emit_card` routes composed cards to `uiBlocks` and a composed pack
    // duplicates itself in prose exactly the way a generated one does.
    const cardsAlreadyDelivered = cardsDelivered;
    const textCap = skillRuns.some((r) => r.blocks.length > 0) ? closingCap : Infinity;
    let roundText = "";
    /**
     * Withholds a malformed tool call so the creator never reads it (prose-call.ts). Created only
     * when the pin is actually armed, so with the flag off `sink` IS `guard.push` and the stream is
     * byte-identical — no wrapper, no buffering, nothing to drift.
     *
     * It sits OUTSIDE the artefact guard: this decides whether text exists at all, that one redacts
     * what survives. Per round, because its decision is made when the round's calls are known.
     */
    const proseGuard = proseCallTool && !alreadyProsePinned ? createProseCallGuard(guard.push) : null;
    const sink = proseGuard ? proseGuard.push : guard.push;
    const toolAcc = new Map<number, { id?: string; name?: string; args: string }>();
    /** The round's `finish_reason` ("length": cut at `max_tokens`), read only to name an emit_card failure. */
    let roundFinish: string | null = null;
    try {
      for await (const chunk of stream) {
        roundFinish = chunk.choices?.[0]?.finish_reason ?? roundFinish;
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;
        if (delta.content && roundText.length < textCap) {
          // A round that speaks after an earlier round spoke opens a new paragraph. The model says it is
          // checking, calls a tool, and answers next round; the two ran together ("anything.Two", live).
          const content =
            roundText === "" && /\S$/.test(fullText) && /^\S/.test(delta.content) ? `\n\n${delta.content}` : delta.content;
          const room = textCap - roundText.length;
          const slice = content.length > room ? content.slice(0, room) : content;
          roundText += slice;
          sink(slice);
        }
        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const acc = toolAcc.get(idx) ?? { args: "" };
            const named = !!acc.name;
            if (tc.id) acc.id = tc.id;
            if (tc.function?.name) acc.name = tc.function.name;
            if (tc.function?.arguments) acc.args += tc.function.arguments;
            toolAcc.set(idx, acc);
            // A step starts the moment its tool's name streams in (step progress §4.2): for a card the
            // arguments ARE the card, and streaming them is the slow part. Only a tool this round binds.
            if (!named && acc.name && roundToolNames.has(acc.name)) {
              const kind = stepKindOf(acc.name);
              if (kind) steps.start(`${round}:${idx}`, kind);
            }
          }
        }
      }
    } catch (err) {
      // A round that throws mid-stream: what the dash guard held still reaches the creator. Not a
      // `finally`: on the normal path the prose-call guard may still push text below, and the
      // release has to come after it.
      dash.release();
      throw err;
    }
    // Resolve the round's calls (ids stable so the assistant message + tool results line up). `step` is the
    // call's step id, "<round>:<stream index>", as it started above.
    const calls = [...toolAcc.entries()]
      .filter(([, c]) => c.name)
      .map(([idx, c], i) => ({ id: c.id ?? `call_${round}_${i}`, name: c.name as string, args: c.args, step: `${round}:${idx}` }));

    /**
     * The prose-call trigger: the model wrote a call instead of making one. Decided HERE because it
     * needs the round's calls — a turn that dispatched normally must never fire, which is the
     * property that gives this trigger its perfect precision over 107 runs (0 fires on a
     * dispatching run). `proseGuard` is non-null only when the pin is armed and unspent.
     */
    const proseCallPinFires =
      proseGuard !== null && calls.length === 0 && proseGuard.sawProseCall();

    /**
     * What the creator actually SAW — the guard has dropped the malformed call when the pin fires
     * and released it verbatim when it does not. It is therefore also what goes into the model's
     * own message history and what gets persisted, the same rule the artefact guard follows.
     *
     * Stripping it from the history is deliberate: the pinned round forces the call regardless, and
     * leaving a malformed call in the transcript is precedent for writing another one.
     */
    const shownRaw = proseGuard ? proseGuard.close(proseCallPinFires) : roundText;
    // End of the round: what the dash guard held goes out now (a tool call may run next), and the
    // stored and replayed text gets the same pass, per round, so it matches what was streamed.
    dash.release();
    const shownText = plainDashes(shownRaw);
    fullText += shownText;
    if (cardsAlreadyDelivered) postCardText += shownText;

    const assistantMsg: Record<string, unknown> = { role: "assistant", content: shownText || null };
    if (calls.length > 0) {
      assistantMsg.tool_calls = calls.map((c) => ({
        id: c.id,
        type: "function",
        function: { name: c.name, arguments: c.args || "{}" },
      }));
    }
    messages.push(assistantMsg);

    // No tool call → the model answered; the loop is done…
    if (calls.length === 0) {
      // …UNLESS it wrote the call instead of making it. Then take one more round with `tool_choice`
      // pinned, which cannot be malformed. Not a retry: no second stream, no second billing path —
      // the round machinery, the gate and the guard are the ones already running.
      if (proseCallPinFires && proseCallTool) {
        pinNextRound = proseCallTool;
        alreadyProsePinned = true;
        continue;
      }
      break;
    }

    // Grounding searches run FIRST and CONCURRENTLY: they are read-only, side-effect-free, and
    // independent of each other, and the model emits them in batches (the streaming spike observed
    // four in one round). Run sequentially they cost the sum of their round-trips — each one is an
    // embed + an RPC, ~10s+, so a four-call round spent ~52s before a single token resumed streaming.
    // Skills stay sequential below: they are paid, leashed by a counter, and emit ordered cards.
    const corpusCalls = input.grounding ? calls.filter((c) => c.name === "search_corpus") : [];
    // Governed SYNCHRONOUSLY and in the model's own call order, before anything is dispatched: the
    // model emits searches in batches, so two identical queries in one round would otherwise both
    // run purely because they were concurrent.
    const governed = corpusCalls.map((call) => {
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(call.args || "{}");
      } catch {
        parsed = {};
      }
      return { call, parsed, verdict: searchGovernor.check(parsed) };
    });
    const corpusResults = await Promise.all(
      governed.map(async ({ call, parsed, verdict }) => {
        if (!verdict.allow) {
          // Not executed: no embed, no RPC, no rows. The refusal IS the tool result.
          steps.done(call.step);
          return { id: call.id, refusal: verdict.refusal, content: "", citable: [] as RetrievedExample[], record: undefined };
        }
        steps.detail(call.step, stepDetail("library", parsed));
        // Row ids only when a composed card could carry one — see ROW_ID_NOTE in corpus-tool.ts.
        // A grounded turn with cards off sends exactly the payload it sends today.
        const res = await executeCorpus(parsed, input.context.platform, round, retrieve, {
          includeRowIds: cardsBound,
        });
        steps.done(call.step);
        return { id: call.id, refusal: undefined, content: res.content, citable: res.citable ?? [], record: res.record };
      }),
    );
    // Appended in the model's own call order (Promise.all preserves it) so results line up with ids.
    for (const r of corpusResults) {
      // A Stop that landed while the searches were out: no source card is shown or saved for a turn
      // the creator ended (the route stops recording too). The rest of the round ends below.
      if (deps.signal?.aborted) break;
      if (r.refusal) {
        toolCalls.push({
          name: "search_corpus",
          ran: false,
          note: r.refusal.repeat ? "repeat search" : "search limit reached",
        });
        messages.push({ role: "tool", tool_call_id: r.id, content: JSON.stringify(r.refusal) });
        continue;
      }
      toolCalls.push({ name: "search_corpus", ran: true });
      messages.push({ role: "tool", tool_call_id: r.id, content: r.content });

      // The CITATION, rendered from the tool's own rows rather than written by the model. Without
      // this the creator only ever sees the model's prose retelling of these numbers, which is a
      // claim it can get wrong; the card is the same data the RPC returned. Emitted only when the
      // search earned a warrant — a source card is itself an assertion that the rows are relevant,
      // so an ungrounded batch (warrant "none") shows nothing and the model degrades in prose.
      const warrant = r.record?.warrant;
      if ((warrant === "topical" || warrant === "structural") && r.citable.length > 0) {
        const block = corpusReferencesBlock(
          r.record?.query ?? "",
          warrant,
          r.citable,
          r.record?.facets as Record<string, string> | undefined,
        );
        input.onBlock(block); // live render this turn…
        uiBlocks.push(block); // …and persist, or the citation vanishes on reload while the prose stays
      }
    }

    // Execute the remaining calls in order, pushing a role:"tool" result the next round reads.
    for (const call of calls) {
      // A stopped turn runs nothing more (spec §4.4): no paid run is admitted (checked before the gate,
      // so nothing is reserved, dispatched or run), and no free tool either: emit_card would show a
      // card, revise_remix would rewrite the creator's sheet, a web lookup would spend, all for a turn
      // the creator ended. Checked again for each call, since a free tool awaits.
      if (deps.signal?.aborted) break;
      if (input.grounding && call.name === "search_corpus") continue; // already serviced above
      // A question panel is on screen this round: nothing else the round called runs (a paid analysis skill, a field,
      // a card, a sheet rewrite, a lookup), since the creator's answer may change it. A second ask_user gets its own
      // refusal below. Each call still gets its one tool result.
      if (askedThisTurn && call.name !== ASK_USER_TOOL.function.name) {
        toolCalls.push({ name: call.name, ran: false, note: "after ask_user" });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({ error: "the question panel is on screen; nothing else runs this turn" }),
        });
        continue;
      }

      // In-thread input affordance: the model asks for what a skill needs → emit an `input-request`
      // block (the field) instead of running anything paid inline. The client renders it inline and
      // runs the action on its OWN route on submit. kind/label/placeholder come from SKILL_CAPABILITIES
      // (no model-generated UI); the model only chose which action + an optional text prefill value.
      if (call.name === "request_input") {
        let action: unknown;
        let rawValue: unknown;
        try {
          const parsed = JSON.parse(call.args || "{}");
          action = parsed.action;
          rawValue = parsed.value;
        } catch {
          /* handled by showInputField's guard */
        }
        showInputField(call.id, action, rawValue);
        continue;
      }

      // ask_user (CHAT_ROUTER): the chat model's question panel. FREE, like request_input; serviced before the skill
      // lookup so it is never mistaken for an unbound paid skill. One panel per turn; the turn ends after this round.
      if (routerMode && call.name === ASK_USER_TOOL.function.name) {
        if (askedThisTurn) {
          toolCalls.push({ name: "ask_user", ran: false, note: "second panel" });
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: "one panel per turn: it is already on screen" }) });
          continue;
        }
        const parsed = parseAskUserArgs(call.args);
        if (!parsed.ok) {
          askFailures++;
          toolCalls.push({ name: "ask_user", ran: false, note: "invalid" });
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify({
              error: parsed.error,
              note:
                askFailures === 1
                  ? "fix exactly that and call ask_user once more, or ask in words"
                  : "do not call ask_user again this turn; ask in one short sentence instead",
            }),
          });
          continue;
        }
        const block = askUserBlock(newAskId(), parsed.questions, call.id);
        input.onBlock(block); // live render this turn…
        uiBlocks.push(block); // …and persist, so a reload restores the panel (the route persists uiBlocks)
        askedThisTurn = true;
        toolCalls.push({ name: "ask_user", ran: true });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({ shown: "question panel", note: "the creator is answering the panel; write nothing more this turn" }),
        });
        continue;
      }

      // Phase 2: the model composed its answer as cards. FREE — no gate, no bill, no onDispatch
      // (that seam labels a run capsule, and nothing runs here). Handled before the skill lookup
      // so it can never be mistaken for an unbound paid skill and answered with the credit line.
      // On a turn the artefact guard covers, `emit_card` is not bound (`cardsBound`), so a call to it
      // skips this branch and falls through to the unknown-skill refusal below, on purpose.
      if (cardsBound && call.name === "emit_card") {
        let parsed: unknown = {};
        let argsUnparseable = false;
        try {
          parsed = JSON.parse(call.args || "{}");
        } catch {
          argsUnparseable = true; // handleEmitCard reports the empty shape; the failure's kind says what happened
        }
        // Under the router a card of the app's own artefacts (ROUTER_APP_RECIPES) renders nothing. Judged on the raw
        // cards before validation, so a hook-set card that also breaks its recipe gets this refusal, not a retry.
        const appRecipe = routerMode ? cardRecipes(parsed).find((r) => ROUTER_APP_RECIPES.has(r as RecipeId)) : undefined;
        const { blocks, error, kind: handled }: EmitCardResult = appRecipe ? { blocks: [] } : await handleEmitCard(parsed);
        // Why nothing rendered, for the route's `chat card` log: the router's refusal, then a cut-off round, then
        // arguments that are not JSON (the handler saw `{}`), then the handler's own reading.
        let kind: EmitCardFailureKind | undefined;
        if (blocks.length === 0) {
          if (appRecipe) kind = "app-recipe";
          else if (roundFinish === "length") kind = "truncated";
          else if (argsUnparseable) kind = "args-unparseable";
          else kind = handled ?? "invalid";
        }

        for (const block of blocks) {
          input.onBlock(block); // live render this turn…
          uiBlocks.push(block); // …and persist, or the card vanishes on reload while the prose stays
          cardsDelivered = true; // …and from here, prose written EARLIER is pre-card narration (F-1)
          streamedAtCard ??= streamedChars;
        }
        steps.done(call.step); // its card (if any) went out first
        toolCalls.push({
          name: "emit_card",
          ran: blocks.length > 0,
          ...(appRecipe ? { note: `router: ${appRecipe} not offered` } : error ? { note: error } : {}),
          ...(kind ? { kind } : {}),
        });

        if (blocks.length > 0) {
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify({
              shown: `${blocks.length} card(s)`,
              note:
                "the cards are shown to the creator; reply with ONE short closing line and do NOT " +
                "restate or rewrite their content in prose",
            }),
          });
          continue;
        }

        // §5's degrade ladder. The first failure names what was wrong and invites one correction —
        // a recipe violation is usually a one-field fix, and losing the card costs the creator the
        // structured answer. The second ends it: prose beats another round of the same tree.
        emitCardFailures++;
        if (appRecipe) {
          // Ends emit_card for the turn (router mode): the model answers in words, and writes no pack in them.
          emitCardWithdrawn = true;
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify({
              error: "the app makes ideas, hooks and scripts",
              note: "do not call emit_card again this turn; answer the creator in prose, without writing ideas, hooks or scripts",
            }),
          });
          continue;
        }
        // Router mode: the second failure (any kind) ends emit_card for the turn, as its result below says.
        if (routerMode && emitCardFailures >= 2) emitCardWithdrawn = true;
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(
            emitCardFailures === 1
              ? {
                  error: error ?? "the card could not be rendered",
                  note: "fix exactly that and call emit_card once more — you get one retry, then answer in prose",
                }
              : {
                  error: error ?? "the card could not be rendered",
                  note: "do not call emit_card again this turn — answer the creator directly in prose instead",
                },
          ),
        });
        continue;
      }

      // Phase 5: revise_remix — FREE (spec §6.2). No gate, no bill, no onDispatch (nothing runs
      // here that the run-capsule seam should label), and it renders nothing (no onBlock, no
      // uiBlocks push — the revised sheet reaches the client only via onRevised → the `revised`
      // SSE frame → RemixBeats' own refetch). Placed BEFORE the skill lookup for the same reason
      // as request_input/emit_card: an unbound name must never be mistaken for a paid skill and
      // answered with the credit line.
      if (call.name === "revise_remix") {
        let parsed: unknown = {};
        try {
          parsed = JSON.parse(call.args || "{}");
        } catch {
          /* handleReviseRemix reports the malformed shape */
        }
        const result = await handleReviseRemix(parsed, {
          ...(deps.remix ?? {}),
          onRevised: input.onRevised,
        });
        toolCalls.push({
          name: "revise_remix",
          ran: result.ok === true,
          ...(result.error ? { note: result.error } : {}),
        });
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
        continue;
      }

      // The web tools (web-tool.ts): free to the creator, leashed per turn, answered as data. Before the skill
      // lookup for the same reason as revise_remix above.
      if (web && WEB_TOOL_NAMES.has(call.name)) {
        let parsed: Record<string, unknown> = {};
        try {
          const raw: unknown = JSON.parse(call.args || "{}");
          if (raw && typeof raw === "object" && !Array.isArray(raw)) parsed = raw as Record<string, unknown>;
        } catch {
          /* webRequest says what is missing */
        }
        // A lookup that failed ends the web for the turn (a second one in the same round included): the model answers
        // from what it knows and says the live check did not answer, never a result that did not happen.
        if (webFailed || webCalls >= MAX_WEB_CALLS) {
          steps.done(call.step);
          toolCalls.push({ name: call.name, ran: false, note: webFailed ? "the live check did not answer" : "web limit reached" });
          const error = webFailed
            ? "no more web lookups this turn, the last one did not answer: answer from what you know and say the live check did not answer"
            : "no more web lookups this turn: answer from what you found";
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error }) });
          continue;
        }
        webCalls++;
        steps.detail(call.step, stepDetail(stepKindOf(call.name) ?? "web", parsed));
        const result = await web(call.name as WebToolName, parsed);
        // A lookup that ran and failed (timed out, a page that would not load) is crossed, never ✓ done (D6), and it
        // is the turn's last.
        if (result.ok) steps.done(call.step);
        else steps.fail(call.step);
        if (!result.ok) webFailed = true;
        toolCalls.push({ name: call.name, ran: result.ok, ...(result.ok ? {} : { note: result.error }) });
        // The links the answer came from, under it (step progress §4.4): saved like the library's Sources card.
        // Only a block the registry takes: the save re-validates every block, and one it refuses would lose
        // the whole turn's save. A refused row is dropped silently; the answer still streams and saves.
        if (result.ok && result.sources && result.sources.length > 0) {
          const block = webSourcesBlock(result.sources);
          if (validateBlock(block).ok) {
            input.onBlock(block); // live render this turn…
            uiBlocks.push(block); // …and persist, or the row vanishes on reload
          }
        }
        // The model reads the answer alone, as before: the sources are the creator's.
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result.ok ? { ok: true, answer: result.answer } : result) });
        continue;
      }

      // The live tools (live-tools/, Part 2 §5): one a turn; the runner claims the platform's daily cap before it spends.
      // Before the skill lookup for the same reason as the web tools above.
      if (live && LIVE_TOOL_NAMES.has(call.name)) {
        let parsed: Record<string, unknown> = {};
        try {
          const raw: unknown = JSON.parse(call.args || "{}");
          if (raw && typeof raw === "object" && !Array.isArray(raw)) parsed = raw as Record<string, unknown>;
        } catch {
          /* the tool says what is missing */
        }
        // A second call this turn, or a call on a round that did not offer one (the last round, whose answer is the
        // turn's last word): nothing is spent on a result no round would read.
        const refusal =
          liveCalls >= MAX_LIVE_CALLS
            ? "one live tool per turn"
            : !roundToolNames.has(call.name)
              ? "no live tool on this round"
              : null;
        if (refusal) {
          steps.done(call.step);
          toolCalls.push({ name: call.name, ran: false, note: refusal });
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: refusal, note: "answer from what you have" }) });
          continue;
        }
        liveCalls++;
        const kind = stepKindOf(call.name);
        if (kind) steps.detail(call.step, stepDetail(kind, parsed));
        let result: LiveToolResult;
        try {
          result = await live(call.name as LiveToolName, parsed, {
            platform: input.context.platform,
            niche: creatorNiche(input.context.profileRow),
            ...(deps.signal ? { signal: deps.signal } : {}),
          });
        } catch (err) {
          // The runners answer failures as data; a throw is still one failed call, never a failed turn.
          console.warn(`[chat-agent] ${call.name} threw: ${err instanceof Error ? err.message : String(err)}`);
          result = { ok: false, error: "the live tool failed and returned nothing" };
        }
        // A call that ran and came back not ok (a paused day, a link that would not open) is crossed, never ✓ done.
        if (result.ok) steps.done(call.step);
        else steps.fail(call.step);
        toolCalls.push({ name: call.name, ran: result.ok, ...(result.ok ? {} : { note: result.error }) });
        // Its blocks are drawn and saved with the turn, unless Stop landed while it was out. Only a block the registry
        // takes: the save re-validates every block, and one it refuses would lose the whole turn's save.
        if (result.ok && !deps.signal?.aborted) {
          for (const block of result.blocks ?? []) {
            if (!validateBlock(block).ok) {
              console.warn(`[chat-agent] ${call.name} returned a block the registry refuses (dropped)`);
              continue;
            }
            input.onBlock(block); // live render this turn…
            uiBlocks.push(block); // …and persist, or it vanishes on reload
          }
        }
        // The model reads the result alone; a failure as the error and the sentence to tell the creator.
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(
            result.ok
              ? result.result
              : { error: result.error, ...(result.tell_the_creator ? { tell_the_creator: result.tell_the_creator } : {}) },
          ),
        });
        continue;
      }

      const skill = byName.get(call.name);
      const withheld = !skill && deps.generatorsWithheld && !sealed ? SKILL_TOOLS.find((s) => s.name === call.name) : undefined;
      if (withheld) {
        // A words-only resume (see `generatorsWithheld`): no paid skill runs, and none is refused as
        // unpaid. One whose cards landed already ran; any other waits for the creator's next message.
        const ran = deps.deliveredSkills?.includes(withheld.skillKey) ?? false;
        toolCalls.push({ name: call.name, ran: false, note: ran ? "already ran" : "withheld" });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(
            ran
              ? {
                  error: "this skill already ran in this answer; its cards are on screen",
                  note: "do NOT run it again or write its content in prose; continue the answer in words",
                }
              : {
                  error: "no content tool runs while this answer is being finished",
                  note:
                    "do NOT write its content in prose; finish the answer in words, and tell the creator " +
                    "they can send a new message to run it",
                },
          ),
        });
        continue;
      }
      if (!skill) {
        toolCalls.push({ name: call.name, ran: false, note: "unknown skill" });
        // Every other refusal below tells the model not to answer the request in prose; this one used to
        // hand back a bare error, and the model read "the tool is unavailable" as licence to write the
        // pack itself. That is the free-content leak, so the same instruction rides here too.
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({
            error: "this skill is not available on this account",
            tell_the_creator: "Making that needs a plan.",
            note: "do NOT write the ideas/hooks/script yourself in prose as a substitute — offer the thinking instead",
          }),
        });
        continue;
      }
      // Under the router only the app starts a run (`routed`): a generator the model calls on its own, though it
      // is not offered (it sees the name in a routed or replayed run), runs nothing.
      if (routerMode && !offeredSkills.includes(skill)) {
        toolCalls.push({ name: call.name, ran: false, note: "router: not offered" });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify({
            error: "the app makes ideas, hooks and scripts; this tool cannot be called",
            note: "do NOT write them in prose; say in one short line that the buttons under your answer make it",
          }),
        });
        continue;
      }
      if ((await runSkillCall(call, skill, round)) === "stop") break;
    }
    // A step whose call never ran (refused, malformed, a stopped round) ends here (step progress §4.2).
    steps.closeAll();
    // The `break`s above leave only this round's call loop; a stopped turn ends here, with no
    // further round and no further checkpoint read.
    if (deps.signal?.aborted) break;
    // A question panel is on screen: the creator's answer is the next turn, so this one ends here.
    if (askedThisTurn) break;
  }

  // The guarded text is what the creator SAW, so it is also what gets persisted — otherwise the
  // redaction would hold for one turn and the raw line would reappear on reload, and land in the
  // next turn's replayed transcript as precedent.
  //
  // F-1, the one deliberate exception. A turn that delivered cards persists only the text written
  // AFTER them. `POST_TOOL_TEXT_CAP` governs each such round, but it is computed per round from a
  // `skillRuns` that is empty until a skill has run — so a round that narrates and calls the skill
  // in one breath ("…I need to pull the outlier data") streamed uncapped and was concatenated in.
  // The route inserts cards as their own message FIRST, so on reload that narration reappears
  // BELOW the cards it was promising, reading as a second, competing answer. Measured 2026-08-15:
  // 14 of 139 card-bearing turns. Dropping it at assembly rather than withholding it at stream time
  // is what keeps round-1 text unbuffered — the cost prose-call.ts §"WHY THIS TRIGGER IS SAFE"
  // refuses to pay — and it never truncates a real answer the way widening the cap would.
  // …and the second half, for the text written AFTER the cards. The loop asked for ONE short
  // closing line, so post-card prose that overruns that budget is a RESTATEMENT, not a closing
  // line — and it is dropped whole rather than truncated. `POST_TOOL_TEXT_CAP` truncates, which its
  // own docstring concedes leaves the creator 600 chars of duplicate cut mid-sentence instead of no
  // duplicate; and it never governed `emit_card` turns at all, because it keys off `skillRuns` and
  // composed cards land in `uiBlocks`. Measured in a browser: a composed card laying out THE SETUP
  // / THE FRAME / THE ESCALATION / THE PAYOFF, with 1,907 chars re-answering it directly below.
  //
  // The budget is per TURN, not per round: N post-card rounds of capped text still stack into N×600
  // of duplicate, which is the same defect wearing a different shape.
  //
  // …and the third exception, for text that was never an answer at all. When `enable_thinking` is on
  // (`CHAT_THINKING=true`; it was on for every composing turn until 2026-12-07), the provider does
  // not ALWAYS keep reasoning in `delta.reasoning_content` — three production rows persisted
  // 18,484–33,165 chars of the model's own planning voice, one of them still carrying a literal
  // `</think>`. Stripped BEFORE any budget is applied, because the longest of those rows wraps a
  // perfectly good 47-char closing line.
  //
  // ⚠️ The no-card branch had NO ceiling whatsoever: `cardsDelivered` is false for a turn that
  // answered in prose, so two of those three rows are untouched by F-1 above and persisted whole.
  // `RUNAWAY_PROSE_CAP` sits in the empty gap between the largest real answer ever measured (3,791)
  // and the smallest leak (18,484) — it is not the prose cap the lane forbids, which would have to
  // reach down to ~600 to bite the search-and-answer turns it protects.
  // A side answer (`routedAlsoAnswer`) is the exception: it is the creator's answer, drawn under the cards, so it
  // is stored as it streamed (ALSO_ANSWER_TEXT_CAP), never dropped for length.
  const closingLine = (() => {
    const closing = stripLeakedReasoning(postCardText);
    return closing.length > closingCap && !routedAlsoAnswer ? "" : closing;
  })();
  const answer = cardsDelivered ? closingLine : capRunawayProse(stripLeakedReasoning(fullText));
  /**
   * A prefetched answer's Sources (owner 2026-12-11): only the rows its words name, and only with today's warrant
   * rule (topical or structural, at least one row). The warrant alone cannot keep Sources off "thanks" (a raw ask
   * clears the floor), the naming does. Sent after the last word and marked `under`, so they are drawn under the
   * words, live and stored (the route writes them after the text row). Never for a turn that ended early.
   */
  const afterText: unknown[] = [];
  if (prefetch && !deps.signal?.aborted) {
    const warrant = prefetch.record.warrant;
    const named = rowsNamedIn(answer, prefetch.citable);
    if ((warrant === "topical" || warrant === "structural") && named.length > 0) {
      const block = corpusReferencesBlock(
        prefetch.ask,
        warrant,
        named,
        prefetch.record.facets as Record<string, string> | undefined,
        { under: true },
      );
      input.onBlock(block);
      afterText.push(block);
    }
  }
  // ⚠️ The unbound exit gets the SAME treatment, not just the strip. It short-circuits `answer`
  // entirely, so applying the cap only there left the guard covering every door but the anonymous
  // one: `FREE_SKILL_TOOLS` is empty, so a sealed `/go` visitor binds no generator and lands here,
  // reasoning could reach them whenever thinking is on (`CHAT_THINKING=true`), and `textCap` is
  // `Infinity` because no skill ran. A TAGLESS monologue — the shape of the largest of the three
  // rows, 33,165 chars — is returned byte-identical by the strip by design, so the strip alone is
  // not a ceiling. Measured at 36,236 in / 36,236 out before this.
  // Same threshold because it is the same population: a visitor turn is all prose and has no card
  // pack, exactly like the no-card branch above.
  //
  // 🔴 `guard.flush()` stays INSIDE the ternary (via `flushUnbound`, called only there). It is not
  // a getter: it settles held state and `emit()`s the release through `onToken`, so hoisting it to
  // a `const` would push extra tokens into the creator's stream on the bound path.
  //
  // F-1 holds here too: once a card landed, only what streamed after it (the bound exit's `postCardText`).
  // Sliced out of the stream's own record, so the cut is the one the screen and `TurnRecord` make.
  const flushUnbound = () => {
    guard.flush();
    const streamed = dash.flush();
    return streamedAtCard === null ? streamed : streamed.slice(streamedAtCard);
  };
  return {
    // Unbound: the artefact guard releases what it held into the dash guard, whose own record is
    // exactly what the creator saw. Bound: every round already released, so `dash.flush()` would
    // emit nothing; it is not called there. A resume that withheld every generator holds nothing
    // either (its guard is off), so it takes the bound exit.
    text: unbound && !withheldOnly ? capRunawayProse(stripLeakedReasoning(flushUnbound())) : answer,
    skillRuns,
    uiBlocks,
    toolCalls,
    // Only when there are some: every other turn's result is the shape it was.
    ...(afterText.length > 0 ? { afterText } : {}),
  };
}
