'use client';

/**
 * ThreadTurn — THE turn renderer. One component, every skill, live or reloaded.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Before this file the app did not have one chat. It had a per-skill VIEWPORT plus a migration
 * step: seven surfaces mounted off `activeTool` (showIdeasView / showHooksView / showChatView /
 * showScriptView / showRemixView / showExploreView / showAccountView), a finished run stayed in
 * its own private view, and it entered the unified thread only when the creator LEFT the skill —
 * via a fold effect that missed `account` and `test` entirely, bailed on a mid-stream switch, and
 * could fail silently after the view had already unmounted. That is the "I ask for hooks, then
 * want something else, and sometimes it doesn't work" report, at its root.
 *
 * A turn is a turn. Whether its blocks arrived over SSE a second ago or came out of the database
 * is a property of the TAIL TURN, not a different component:
 *
 *     ThreadUserTurn(userTurn)
 *     → ThreadIntro(skill, audience, platform, hookLine)   ← run-header block, or the live run
 *     → SkillProgress(STAGE_PLANS[skill])                  ← live spine, or collapsed receipt
 *     → MessageBlocks(blocks)                              ← the cards, all 18 types, ungated
 *     → RunWarnings / OutliersOffer
 *     → ThreadOutro(followupText, forward chip, followupsForKind(skill))
 *
 * Nothing here reads `activeTool`. There is no second surface to race with, so the bug class
 * cannot exist.
 *
 * WHERE THE SKILL COMES FROM, in precedence order:
 *   1. `live.skill`      — this turn is the in-flight run; the composer knows what it started.
 *   2. `run-header`      — the persisted stamp (blocks.ts RunHeaderBlockSchema), written by each
 *                          skill route as the first block of its assistant message.
 *   3. `classifyTurn()`  — the legacy fallback: infer from the rendered block types. Pre-existing
 *                          threads carry no stamp and must still get their intro/receipt/outro,
 *                          so this is what makes the change need no backfill migration.
 *
 * ⚠️ The skill id here is the DISPLAY namespace (`ChatTurnKind` — "ideas", PLURAL), never the
 * composer `ToolId` ("idea", singular). The two differ in exactly this one id and a cast between
 * them cannot fail at compile time; that is how F-017 shipped. `classifyTurn` and
 * `followupsForKind` both speak ChatTurnKind, and STAGE_PLANS/SKILL_RUN_META key off it too.
 */

import { MessageBlocks } from '@/components/thread/message-blocks';
import { ThreadAssistantTurn, ThreadUserTurn } from '@/components/thread/thread-shell';
import {
  ThreadIntro,
  ThreadOutro,
  outroFallback,
  type ForwardChip,
  type ThreadSkill,
} from '@/components/thread/conversational-frame';
import { SkillProgress, STAGE_PLANS, type StageState } from '@/components/thread/progress-checklist';
import { SkillRunError, RunWarnings } from '@/components/thread/run-notices';
import { runErrorCopy } from '@/lib/net/run-failure';
import { OutliersOffer } from '@/components/thread/outliers-offer';
import { SKILL_RUN_META } from '@/components/thread/run-capsule';
import { ChatTypingIndicator } from '@/components/thread/thread-loading';
import type { RunEvidence } from '@/lib/tools/evidence';
import type { ActiveStep } from '@/lib/tools/chat-steps';
import type { RunStep } from '@/lib/tools/run-steps';
import {
  cardLinesOf,
  classifyTurn,
  followupsForKind,
  type ChatTurnKind,
} from '@/lib/tools/chat-followups';
import { useOnWriteScriptHook } from '@/lib/hook-test-context';
import type { BlockOrigin, RehydrateTurn } from '@/components/app/home/rehydrate-thread';
import { videoOfTurn } from '@/components/thread-next/user-turn';
import { ThreadTurnNext } from '@/components/thread-next/thread-turn-next';
import { NEW_LOOK_ENABLED } from '@/lib/flags/new-look';

/** The four skills that have an authored intro line (conversational-frame `introLine`). */
const SKILLS_WITH_INTRO: readonly string[] = ['hooks', 'ideas', 'script', 'remix'];

/**
 * Stage B (B3): what the thinking dots say while the router is still deciding.
 *
 * "Looks like" is the whole copy decision. The pre-router is a keyword heuristic that runs before
 * the model has committed to anything, so a claim ("Writing hooks…") would be a guess wearing the
 * intro's voice — and when the agent then answers in prose instead, the creator watched the app
 * announce a run that never happened. Hedged, it stays true either way, and the real `dispatch`
 * frame replaces the row within seconds. An unrecognized guess maps to nothing and the label falls
 * back to "Thinking…" (thread-loading.tsx) rather than naming a skill this table does not know.
 */
const PRE_GUESS_LABEL: Record<string, string> = {
  ideas: 'Looks like an ideas run…',
  hooks: 'Looks like a hooks run…',
  script: 'Looks like a script run…',
};

/**
 * Per-skill W2 error copy moved to `lib/net/run-failure.ts` (2026-08-07), because keying it by
 * SKILL alone was only half the question. Explore's "Check the handle or niche" is right when the
 * source really was unreachable and a lie when the device was offline — it accuses a handle that
 * is fine, which is the same defect PR #449 fixed in calibrate. `runErrorCopy` resolves cause
 * first, skill second, default last. The per-skill strings moved verbatim.
 */

/**
 * The in-flight half of a turn. Absent ⇒ this is a settled turn (persisted, or just-completed and
 * already swapped into history) and renders from `blocks` alone.
 *
 * Field coverage is deliberately loose because the seven stream hooks are not uniform: `remix` has
 * no `warnings`, `explore`/`chat` have neither `followupText` nor `warnings`, and `account-read`
 * exposes a single `block` rather than `stages`/`toBlocks`. Normalizing at the boundary (see
 * use-active-run.ts) is what lets ONE renderer serve all of them without rewriting the parsers.
 */
export interface LiveRun {
  /** ChatTurnKind — the display namespace, NOT ToolId. */
  skill: ChatTurnKind;
  isStreaming: boolean;
  stages?: StageState[];
  /**
   * The artifacts the run has touched so far (`evidence` SSE frame) — the proven outlier videos a
   * grounded generation is drafting against, the post remix just resolved. Rendered INSIDE the live
   * spine (see progress-checklist.tsx). Ephemeral like stages: never persisted, so a reloaded turn
   * shows the receipt without it, exactly as it shows no stage timings.
   */
  evidence?: RunEvidence | null;
  /**
   * The run's checkpoints so far (spec 2026-12-07 §3): its `run-step` frames; a run left and come back
   * to, its left run's (this tab) or its question row's (a reload). The new look's wait draws them. Not
   * `step`, the chat's live line below.
   */
  steps?: readonly RunStep[];
  /** When the run began, for a wait drawn after the send (a reopened chat): its "about N s" counts from it. */
  startedAt?: number | null;
  /** A video test reopened mid-run: its running card (`VideoRunning`) in the wait's place. */
  videoRun?: { analysisId: string; startedAt: number } | null;
  followupText?: string | null;
  warnings?: string[];
  error?: string | null;
  outliersAvailable?: boolean;
  /** Intro inputs — the run's audience/platform, and the input hook a script was built from. */
  audienceLabel?: string;
  platform?: string;
  hookLine?: string | null;
  /**
   * Stage B (B3): the pre-router's PROVISIONAL guess at where a typed ask is heading, streamed
   * before the agent loop commits (`predispatch`, certain:false). It labels the thinking dots as a
   * HINT and nothing more — the moment the real `dispatch` frame lands, `skill` becomes that skill
   * and this row is replaced by the run spine. Absent ⇒ the honest "Thinking…".
   */
  preGuess?: string | null;
  /**
   * What the chat is doing while it works (spec 2026-12-07-chat-step-progress §4.6): a library search, a web
   * lookup, a page read or a card being composed, with the model's own words once known. Read only by the new
   * look, only while no skill run is named. Live only.
   */
  step?: ActiveStep | null;
  /**
   * The chat route cut this run off (turn durability §4.5): it saved what was delivered, and the new
   * look draws the cut-off line in place of the failure box, its Retry the run's own (`onRetry`,
   * which continues the turn).
   */
  cutOff?: boolean;
  onRetry?: () => void;
  onFindOutliers?: () => void;
  /** A live Try again or Edit (chat regenerate and edit §6.6): how many versions the turn will have; drawn as `n / n`, disabled. */
  versionCount?: number | null;
}

export interface ThreadTurnProps {
  /** The creator's question for this turn. Null ⇒ no bubble (a leading assistant turn). */
  userTurn?: string | null;
  /** Every block this turn produced, in order — INCLUDING its `run-header` (see below). */
  blocks: unknown[];
  /** Present only on the tail turn while a run is in flight or just settled. */
  live?: LiveRun | null;
  /** This turn's offset into the ambient room's flat ledger (positional card ids). */
  ambientBaseIndex?: number;
  /**
   * Per-block provenance aligned with `blocks` — passed straight through to MessageBlocks so a
   * save can record the message row it came from. Optional; absent on live turns, whose blocks are
   * not persisted yet.
   */
  blockOrigins?: BlockOrigin[];
  /**
   * A stored turn's steps (its answer's `body.steps`; a run kept as failed with no answer, its question's):
   * the new look draws them above the answer, folded to one line, or open when one failed.
   */
  steps?: readonly RunStep[];
  /**
   * Show the next-step chips under this turn's outro. Default `true` (every settled turn, as
   * before). Under the new look `PersistedThreadStream` passes `false` for every turn but the
   * last, so the chips sit under the last answer only (spec 2026-11-20 §4.4).
   */
  showFollowups?: boolean;
  /**
   * New look: this turn may offer "Retry the rest" on its cut-off line (turn durability §4.5): it is
   * the thread's last turn and no run is in flight (owner 2026-12-07, "last turn only"). A resume is
   * appended at the thread's end, so from any earlier turn it would land under a newer question.
   * Default `false`: a turn drawn anywhere else offers none. `PersistedThreadStream` decides it.
   */
  offerResume?: boolean;
  /** The turn's question row id (chat regenerate and edit). */
  userMessageId?: string | null;
  /** Every version of this turn, oldest first; absent for a turn of one. */
  versions?: RehydrateTurn[];
  /** The index in `versions` of the version given as this turn. */
  versionIndex?: number;
  /**
   * New look: this turn may offer Try again and Edit, and its arrows choose (§6.2, §6.5): the thread's last
   * turn with no run in flight. Default false. `PersistedThreadStream` decides it.
   */
  offerOps?: boolean;
}

/** Read the persisted run stamp off the turn, if it has one. */
function readRunHeader(
  blocks: unknown[],
): { skill: string; audienceLabel?: string; platform?: string; hookLine?: string | null } | null {
  for (const raw of blocks) {
    const b = raw as { type?: string; props?: Record<string, unknown> } | null;
    if (b?.type !== 'run-header') continue;
    const props = b.props ?? {};
    if (typeof props.skill !== 'string') continue;
    return {
      skill: props.skill,
      audienceLabel: typeof props.audienceLabel === 'string' ? props.audienceLabel : undefined,
      platform: typeof props.platform === 'string' ? props.platform : undefined,
      hookLine: typeof props.hookLine === 'string' ? props.hookLine : null,
    };
  }
  return null;
}

/**
 * Split the run's closing markdown off the tail of the block list so it renders as the OUTRO
 * (styled, with chips + follow-up pills) rather than as an anonymous markdown block sitting among
 * the cards. The skill routes persist that line as a trailing `markdown` block (hooks/route.ts:360
 * and siblings), which is why a reloaded turn used to lose the outro treatment even though the text
 * survived.
 *
 * Index-safe: only a TRAILING block is removed, so every earlier block keeps its position and the
 * ambient ledger's positional card ids stay aligned. Applied ONLY to stamped/live skill turns —
 * a chat-agent turn's closing text (`origin: "chat-agent"`) is its whole answer and stays put.
 */
function splitTrailingOutro(blocks: unknown[]): { body: unknown[]; outroText: string | null } {
  const last = blocks[blocks.length - 1] as
    | { type?: string; props?: { text?: unknown; origin?: unknown } }
    | undefined;
  if (last?.type !== 'markdown') return { body: blocks, outroText: null };
  if (last.props?.origin === 'chat-agent') return { body: blocks, outroText: null };
  const text = typeof last.props?.text === 'string' ? last.props.text.trim() : '';
  if (!text) return { body: blocks, outroText: null };
  return { body: blocks.slice(0, -1), outroText: text };
}

/** The rank of the turn's top card, for the outro's forward chip + `outroFallback`. */
function topCard(blocks: unknown[]): { type: string; props: Record<string, unknown> } | null {
  for (const raw of blocks) {
    const b = raw as { type?: string; props?: Record<string, unknown> } | null;
    if (!b?.type || !b.props) continue;
    if (b.type === 'hook-card' || b.type === 'idea-card' || b.type === 'script-card') {
      return { type: b.type, props: b.props };
    }
  }
  return null;
}

/**
 * The fork (thread answers step 1, plan 2026-11-21 Task 5): the new look draws every turn through
 * `ThreadTurnNext`; the flag-off build keeps this file's renderer, unchanged. The flag is a
 * build-time constant, so the two never swap at runtime, and no hook runs before the branch.
 */
export function ThreadTurn(props: ThreadTurnProps) {
  return NEW_LOOK_ENABLED ? <ThreadTurnNext {...props} /> : <ThreadTurnLegacy {...props} />;
}

function ThreadTurnLegacy({
  userTurn,
  blocks,
  live,
  ambientBaseIndex,
  blockOrigins,
  showFollowups = true,
}: ThreadTurnProps) {
  const onWriteScript = useOnWriteScriptHook();

  const header = readRunHeader(blocks);
  // Precedence: the live run knows best, then the persisted stamp, then infer from block types.
  const blockTypes = blocks
    .map((b) => (b as { type?: string } | null)?.type)
    .filter((t): t is string => typeof t === 'string');
  const skill: ChatTurnKind =
    live?.skill ?? ((header?.skill as ChatTurnKind | undefined) || classifyTurn(blockTypes));

  const isSkillRun = !!live || !!header || skill !== 'chat';
  const isStreaming = live?.isStreaming ?? false;
  const stages = live?.stages ?? [];
  const plan = (STAGE_PLANS as Record<string, string[] | undefined>)[skill];
  const meta = SKILL_RUN_META[skill];

  // The run is LIVE (label + spine) until its stages all land `done` — the beat where the pipeline
  // hands over to cards — then it collapses to the ✓ receipt that stays above them for the turn.
  // `stages.length === 0` counts as live because a fresh dispatch CLEARS the stage list and the
  // first stage event is still in flight.
  //
  // ⚠️ This pivots on the RUN, not on `isStreaming`. A chat-dispatched skill produces its cards at
  // the END of the pipeline while the SSE stream is still open (the route keeps it open to stream
  // the closing line), so gating on `isStreaming` would hold those cards back until the socket
  // closed.
  const runLive = isStreaming && (stages.length === 0 || stages.some((s) => s.status !== 'done'));

  // Pull the closing line out of the card list ONLY once the run has settled. While it is live,
  // streamed markdown is PROSE — the agent's "on it, generating a few angles" preamble, or a plain
  // answer arriving token by token — and yanking the last block into the outro slot (which only
  // renders on settle) would make the whole wait look silent.
  const { body, outroText: persistedOutro } =
    isSkillRun && !runLive ? splitTrailingOutro(blocks) : { body: blocks, outroText: null };

  // The intro orients the turn from its INPUTS (copy floor §2) — it never cites a result, so it is
  // honest at submit time AND on reload. Only the four authored skills have one.
  const introSkill = SKILLS_WITH_INTRO.includes(skill) ? (skill as ThreadSkill) : null;
  // 'your audience', never 'General' (Stage A, F-3): "General" is the NAME of a real
  // audience, so guessing it here was indistinguishable from knowing it — a chat-routed
  // @mrbeast run flashed "General" until the stamp hydrated. A turn with no stamp gets
  // the honest neutral, not a specific audience it may not have run against.
  const audienceLabel = live?.audienceLabel ?? header?.audienceLabel ?? 'your audience';
  const platform = live?.platform ?? header?.platform ?? 'tiktok';
  const hookLine = live?.hookLine ?? header?.hookLine ?? null;

  const top = topCard(body);
  const topRank = typeof top?.props.rank === 'number' ? (top.props.rank as number) : undefined;
  // The outro's forward chip is the single next step, derived from a REAL card handoff — never a
  // chip without a destination. Hooks→script is the one chain with a live context handler.
  const chips: ForwardChip[] =
    skill === 'hooks' && top?.type === 'hook-card' && typeof top.props.hookLine === 'string'
      ? [
          {
            label: `Write a script from #${topRank ?? 1} →`,
            primary: true,
            onClick: onWriteScript
              ? () =>
                  onWriteScript(
                    top.props.hookLine as string,
                    String(top.props.audienceArchetype ?? ''),
                  )
              : undefined,
          },
        ]
      : [];

  const outroText =
    live?.followupText ??
    persistedOutro ??
    (introSkill ? outroFallback(introSkill, topRank) : null);

  const warnings = live?.warnings ?? [];
  const hasError = !!live?.error && !isStreaming;

  // ── What is visible WHILE the run is still live ────────────────────────────
  // Scored CARDS land in one clean beat once the run settles — never half-drawn mid-stream, which
  // is the rule the per-skill views enforced and the reason a card never flickers between an
  // interim band and its real one. PROSE is the opposite: a chat answer that withheld its markdown
  // until `done`, or a "on it — generating a few angles" preamble held back until the pipeline
  // finished, would read as a dead app for the whole wait.
  const visible = runLive
    ? body.filter((b) => (b as { type?: string } | null)?.type === 'markdown')
    : body;

  // Provenance has to survive the SAME two transforms the body just went through, or every saved
  // ref shifts: splitTrailingOutro drops the trailing block, and the live filter drops every
  // non-markdown one. Tracked as INDICES into the original `blocks` rather than by slicing a
  // parallel array, so the two can never drift apart. The outro split only ever removes the last
  // element, which is what makes `slice(0, body.length)` an exact inverse of it.
  const visibleOrigins = blockOrigins
    ? (runLive
        ? blocks
            .map((_, i) => i)
            .slice(0, body.length)
            .filter((i) => (blocks[i] as { type?: string } | null)?.type === 'markdown')
        : blocks.map((_, i) => i).slice(0, body.length)
      ).map((i) => blockOrigins[i] ?? null)
    : undefined;

  // A skill was involved when the run names one (the chat agent's `dispatch` frame does) or stages
  // arrived (legacy streams carry no dispatch frame and must NOT be labeled with a guess).
  const skillInvolved = (!!live && skill !== 'chat') || stages.length > 0;
  // Pure-chat "thinking" dots: streaming with nothing yet AND no skill involved. A grounded/plain
  // chat turn emits no stages and no dispatch, so this is the honest wait for a conversational answer.
  const thinking = isStreaming && visible.length === 0 && !skillInvolved;

  // ── The receipt on a RELOADED turn ─────────────────────────────────────────
  // `SkillProgress` renders NOTHING for a settled run with no recorded stages, and stage events are
  // ephemeral — they are never persisted. So a reloaded thread used to lose every run's receipt,
  // leaving a bare card dump where the live turn had shown "✓ Ran your audience · 3 steps".
  //
  // A persisted turn that carries this skill's cards is a run that COMPLETED — that is what
  // producing cards means — so its canonical plan (STAGE_PLANS, the real phase boundaries each
  // runner emits) is replayed as done. Reconstruction, not fabrication: the steps are the ones that
  // actually ran, and nothing is claimed about a run that produced nothing.
  const settledStages =
    stages.length === 0 && !live && plan && body.length > 0
      ? plan.map((name) => ({ name, status: 'done' as const }))
      : stages;

  // A settled turn with nothing in it renders nothing (a bare rehydrate slot, a reset live run).
  const hasAssistantContent =
    body.length > 0 || isStreaming || stages.length > 0 || !!outroText || hasError;

  return (
    <>
      {userTurn?.trim() ? (
        // `video` is the new look's (the tile above the bubble): read only under the flag.
        <ThreadUserTurn text={userTurn.trim()} video={NEW_LOOK_ENABLED ? videoOfTurn(blocks) : undefined} />
      ) : null}
      {hasAssistantContent && (
        <ThreadAssistantTurn>
          {hasError && (() => {
            // Cause first, skill second, default last (lib/net/run-failure.ts). The `meta`
            // fallback survives for skills with no override and no cause: it names the run.
            const copy = runErrorCopy(live?.error, skill);
            const isDefaultLabel = copy.retryLabel === 'Retry the run';
            return (
              <SkillRunError
                onRetry={live?.onRetry}
                retryLabel={isDefaultLabel && meta ? `Retry the ${skill} run` : copy.retryLabel}
                headline={copy.headline}
                body={copy.body}
              />
            );
          })()}

          {introSkill && (
            <ThreadIntro
              skill={introSkill}
              audienceLabel={audienceLabel}
              platform={platform}
              hookLine={hookLine}
              // Past tense once the run is over — the intro persists now, so it is read long after
              // the run it describes (see introLine's `settled`).
              settled={!runLive && !isStreaming}
            />
          )}

          {/* The honest wait for a plain conversational answer — no skill, so no spine to show.
              Stage B (B3): while the router is still deciding, the pre-router's guess labels this
              row as a hint, so the ~4.8s before `dispatch` is no longer a bare, silent wait. */}
          {thinking && (
            <ChatTypingIndicator
              label={live?.preGuess ? PRE_GUESS_LABEL[live.preGuess] : undefined}
            />
          )}

          {/* The loading state: a live spine while the run is in flight, the collapsed receipt
              after. A reloaded turn shows the same receipt — see settledStages above. */}
          {(skillInvolved || settledStages.length > 0) && (
            <SkillProgress
              stages={settledStages}
              plan={plan ?? settledStages.map((s) => s.name)}
              isStreaming={runLive}
              summaryLabel={meta?.done ?? 'Ran the skill'}
              runningLabel={meta?.running}
              tookLabel={meta?.took}
              evidence={live?.evidence ?? null}
            />
          )}

          {visible.length > 0 && (
            <div
              className={runLive ? 'flex flex-col gap-3' : 'reading-reveal flex flex-col gap-3'}
              aria-live={runLive ? 'polite' : undefined}
              aria-atomic={runLive ? false : undefined}
            >
              <MessageBlocks
                body={visible}
                ambientBaseIndex={ambientBaseIndex}
                blockOrigins={visibleOrigins}
              />
            </div>
          )}

          {!runLive && warnings.length > 0 && <RunWarnings warnings={warnings} />}

          {!runLive && live?.outliersAvailable && live.onFindOutliers && (
            <OutliersOffer onFindOutliers={live.onFindOutliers} />
          )}

          {!runLive && (
            <ThreadOutro
              text={outroText}
              chips={chips}
              followups={showFollowups ? followupsForKind(skill) : []}
              // Stage B (B2): the cards this turn actually put on screen, so a `carryCards` chip
              // ("Punch them up") sends THEM rather than a subject-less sentence the next run has
              // to guess at. Read off `body` — the same list the cards render from, after the
              // outro split — so a chip can never carry a line that is not above it.
              cardLines={cardLinesOf(body)}
            />
          )}
        </ThreadAssistantTurn>
      )}
    </>
  );
}
