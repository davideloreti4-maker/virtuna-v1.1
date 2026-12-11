'use client';

/**
 * useChatStream — SSE consumer for POST /api/tools/chat (Plan 05-03, Task 1).
 *
 * CRITICAL: uses fetch + res.body.getReader() (NOT EventSource).
 * EventSource is GET-only and cannot POST a body (BLOCKER-1).
 *
 * SSE event contract (from 05-01-SUMMARY.md / route.ts):
 *   event: meta  { coldStart: boolean, turnId: string } — cold-start signal (D-08) + the turn's id; FIRST
 *   event: token { delta: string }       — per-token text chunk
 *   event: step  { id, kind, detail?, status } — what the chat is doing (chat-steps.ts); the latest active one is `step`
 *   event: predispatch { skill, certain, sideAnswer? } — the run the route will make; `sideAnswer` (CHAT_ROUTER):
 *                                          its message also asks a question, so the text is that answer (toBlocks)
 *   event: done  { }                     — stream complete
 *   event: error { message: string, resumable?: true } — the turn broke: always "The answer was cut
 *                                          off." `resumable`: the route saved what was delivered, with a
 *                                          `cut-off` status, so Retry continues it; without it Retry
 *                                          asks again
 *
 * Turn durability (spec 2026-12-07-chat-turn-durability §4.1, §4.2, §4.5): every send mints a turn id
 * and posts it with the ask; Stop tells the route (`/api/tools/chat/stop`) BEFORE it drops the request,
 * so the route stops instead of finishing the turn for a creator it thinks has left; a turn the route
 * cut off is continued by its Retry (`resumeOf`), never asked again.
 *
 * Exposes:
 *   - streamingText: accumulated assistant turn text (in-flight)
 *   - coldStart: true when the meta frame carried coldStart=true (D-08)
 *   - error: string | null (ChatThreadView renders the UI-SPEC error copy off this)
 *   - toBlocks(): single MarkdownBlock array for rendering via MessageBlocks
 *
 * Mirrors use-hooks-stream.ts: mount-guard + abort discipline.
 */

import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import { raiseCreditWall, reportCredit402 } from '@/lib/billing/credit-wall';
import { isCreditQuotaExceeded } from '@/lib/billing/quota-error';
import { reportSession401, SessionExpiredRefusal } from '@/lib/auth/session-expired';
import { CUT_OFF_LINE, resolveRunError } from '@/lib/net/run-failure';
import { forgetResumeSent, noteResumeSent } from '@/lib/thread-next/resumes-sent';
import type { AskAnswerProps, MarkdownBlock } from '@/lib/tools/blocks';
import type { StageState } from '@/components/thread/progress-checklist';
import { parseRunEvidence, type RunEvidence } from '@/lib/tools/evidence';
import { useLetGoRun, type StreamHookOptions } from '@/hooks/queries/use-let-go-run';
import { tellChatStop } from '@/hooks/queries/tell-chat-stop';
import type { RunStep } from '@/lib/tools/run-steps';
import { NEW_LOOK_ENABLED } from '@/lib/flags/new-look';
import { RESULT_TYPES } from '@/lib/thread-next/answer-parts';
import { parseStepFrame, type ActiveStep, type StepFrame } from '@/lib/tools/chat-steps';

// ── Types ──────────────────────────────────────────────────────────────────────

/** How `start` ended, when the caller has something to undo: `'refused'` is the meter's pre-stream 402. */
export type ChatStartOutcome = 'refused' | undefined;

export interface UseChatStreamReturn {
  /** Accumulated assistant turn text (in-flight, empty when idle/complete). */
  streamingText: string;
  /**
   * Skill card-blocks streamed inline this turn (CHAT_AGENT_DISPATCH — event: block), in arrival
   * order. Empty on a plain chat turn. Rendered via MessageBlocks in ChatThreadView so a
   * chat-dispatched ideas/hooks/script run shows its real cards in the SAME thread. Raw blocks
   * (MessageBlocks re-validates each), so the type is intentionally loose.
   */
  streamingBlocks: unknown[];
  /**
   * Pipeline stages from the dispatched skill's real phase boundaries (event: stage). Empty on a
   * plain chat turn. Feeds the progress spine, mirroring the skill-route stream hooks. Cleared on
   * each `dispatch` event so a second skill run in one turn starts a fresh spine.
   */
  stages: StageState[];
  /**
   * The run's steps (`run-step` SSE frames, spec 2026-12-07 §3): each checkpoint the server reported,
   * upserted by id. Cleared by every start and by reset(). A run let go keeps writing them to its left run
   * instead. (Not the chat's `step`, its live line, which stays as it is.)
   */
  steps: RunStep[];
  /**
   * What the chat is doing right now (`step` SSE frame, spec 2026-12-07-chat-step-progress §4.6): the latest
   * step still running, with the model's own words once they are known. Null between steps, and cleared on
   * done, on the stream's end and on Stop. Live only.
   */
  step: ActiveStep | null;
  /**
   * The real artifacts this run touched mid-flight (`evidence` SSE frame): the proven outlier
   * videos it is grounded on, or the post it resolved. Rendered by the loading spine's evidence
   * rail (run-evidence.tsx). null on a run that produced none — an ungrounded generation, a
   * resolve that returned no handle and no cover — and the rail then renders nothing.
   */
  evidence: RunEvidence | null;
  /**
   * The skill the agent committed to running this turn (event: dispatch — the display key:
   * 'ideas' | 'hooks' | 'script' | …), or null on a plain chat turn / before any dispatch.
   * Arrives BEFORE the first stage event, so the run capsule can label itself and seed the
   * skill's stage plan while the pipeline is still spinning up. Holds the LATEST dispatch when
   * a turn runs two skills.
   */
  dispatchedSkill: string | null;
  /**
   * The dispatched runners' REAL warnings (event: warning — Stage A). A degraded
   * chat-dispatched run (grounding failed, a card dropped by validation, an anchor not
   * honored) used to stream nothing here while the dedicated routes warned; RunWarnings
   * renders these under the turn. Empty on a clean or plain-chat turn.
   */
  warnings: string[];
  /** True while the SSE stream is active. */
  isStreaming: boolean;
  /**
   * Error string if the stream or route failed. Null when no error. A turn the route cut off (its
   * `error` frame) is always `CUT_OFF_LINE`, whatever the frame said.
   */
  error: string | null;
  /**
   * This run's turn id: minted by `start` and posted with the ask, then the one the `meta` frame
   * names. Null before the first start and after `reset()`.
   */
  turnId: string | null;
  /** The cut-off turn this run continues (`start`'s `resumeOf`: "Retry the rest"), else null. */
  resumeOf: string | null;
  /**
   * The question row of the version this run replaces (Try again or Edit, spec 2026-12-07-chat-regenerate-edit
   * §6.6), else null. Cleared by the next start and by reset().
   */
  replaces: string | null;
  /**
   * The version of the thread's last turn on screen (§6.5), written by the composer: every start posts it as
   * `chosen`, except a resume, which continues a turn as it stands. Null: none to name.
   */
  chosenRef: MutableRefObject<string | null>;
  /**
   * The turn the route cut off and saved (its `error` frame, marked `resumable`), when this run ended
   * that way: its Retry continues that turn (`retry`). Null for any other ending (an error frame
   * without `resumable` included), and after `reset()`.
   */
  cutOffTurnId: string | null;
  /** True once the stream has completed (done event received). */
  isDone: boolean;
  /**
   * The creator pressed Stop while this run's request was out. A stopped run is still a run: its
   * turn (the creator's message above it) stays on screen even when Stop came before a single
   * word, as it does for a run stopped mid-answer. Cleared by the next start and by reset().
   */
  isStopped: boolean;
  /**
   * How many runs this stream has started (a refine and a retry each count). A new number is a new
   * run even when no render saw it streaming: a request refused at once ends in the render it began in.
   */
  runs: number;
  /**
   * True when the meta frame carried coldStart=true (D-08).
   * Resets to false on reset() (between sends).
   */
  coldStart: boolean;
  /**
   * Sticky session-level flag: true once coldStart was ever true this session.
   * Used by ChatThreadView to gate the one-time cold-start nudge (D-08).
   * NOT reset by reset() — persists for the life of the hook instance.
   */
  nudgeShown: boolean;
  /**
   * The pre-router's provisional guess (Stage B, B3 — event: predispatch, certain:false), or
   * null. Rendered as a HINT beside the thinking dots, never as a claim: the real `dispatch`
   * frame replaces it (dispatchedSkill wins), and a plain answer's first token makes the
   * thinking row — hint included — disappear. A `certain:true` predispatch (a chip/CTA pinned
   * the skill) never lands here; it sets `dispatchedSkill` directly, seeding the full capsule.
   */
  preGuess: string | null;
  /**
   * Phase 5 (Task 2) — the refresh channel. Each `revised` SSE frame (revise_remix's free-tool
   * side channel, event: revised) becomes one entry here, in arrival order, with a per-blueprintId
   * incrementing `nonce` — the focusVideo (composer.tsx) nonce trick, so a SECOND revision of the
   * same sheet is still a distinct signal even though blueprintId hasn't changed. Composer folds
   * this into RemixRefreshContext's `counters` map; RemixBeats reads its own blueprintId's counter
   * to know it must refetch, since the thread reload never remounts it.
   *
   * Deliberately NOT reset by start()/reset() — mirrors nudgeShown. A revision is a durable fact
   * about a card already on screen, not this-turn's live render state; clearing it on the next
   * send would make an unrelated later turn silently drop the counter RemixBeats depends on.
   */
  revisedSheets: Array<{ blueprintId: string; variant: number; nonce: number }>;
  /**
   * Start the chat stream. Call from the composer chat send.
   * ask: the user's question/message (required — server enforces).
   * platform: current platform selection ("tiktok" | "instagram" | "youtube").
   * skill: OPTIONAL — the generator a tapped follow-up chip declared (chat-followups.ts `skill`).
   *   Only a chip sets it; a typed message never does. The server pins the agent's first tool
   *   choice to it, so a chip the creator pressed under hook cards actually runs instead of being
   *   re-litigated as a vague ask. Ignored server-side unless that skill is bound for this user.
   * opts: OPTIONAL Stage B data riders (one-brain flag) — `anchor` is the exact line a card CTA
   *   was pressed on (B1); `cards` is the pack a tapped chip refers to (B2). Only meaningful
   *   beside `skill`; the server drops them otherwise. `resumeOf` is "Retry the rest": the id of
   *   the cut-off turn this run continues (the ask is that turn's own). A resume the route refuses
   *   (409: already continued, not the latest cut-off turn) is quiet: no error, and the run ends as
   *   done, so the composer's fold reads the thread again and the stored turn decides what it shows.
   *   `replaces` is Try again or Edit: the question row of the version this run replaces. A replacement the
   *   route refuses (409: no longer the last turn) is quiet, as a resume is.
   *   `answer` is an ask-back panel's answer (Part 2): the panel's id and the picks; `ask` is its visible text.
   *   The route resolves it against the stored panel; one that no longer fits is read as a typed message.
   * Resolves to `'refused'` when the weekly meter refused the turn before its stream started (402, nothing
   * saved, the wall dialog raised) and the run is still the one on screen: the caller that drew the ask as a
   * sent turn puts it back. Every other ending (an answer, an error line, a Stop, a quiet 409, a run let go)
   * resolves to undefined.
   */
  start: (
    ask: string,
    platform: string,
    skill?: string,
    opts?: { anchor?: string; cards?: string[]; resumeOf?: string; replaces?: string; answer?: AskAnswerProps },
  ) => Promise<ChatStartOutcome>;
  /**
   * The failed turn's Retry. A turn the route cut off (`cutOffTurnId`) is continued: its ask, skill and
   * riders again, naming that turn (`resumeOf`), since the route already stored the ask and what was
   * delivered, and asking again would store the ask twice and run the turn again (the route keeps the
   * chip only when no card had landed). Any other failure replays the last start() exactly as it was
   * made: same ask, platform, skill and riders. No-op before the first start.
   */
  retry: () => Promise<void>;
  /**
   * End the run in flight: Stopped at once (frames still on their way are dropped), then the route
   * is told (`/api/tools/chat/stop`), then the request is aborted. The abort waits for that call, at
   * most `STOP_TELL_MS`: a disconnect the route has no Stop for reads as the creator leaving, and
   * the route finishes the turn in the background.
   */
  stop: () => void;
  /**
   * Let go of the request in flight without ending it (a thread switch): it runs to its end in the
   * background, so its route stays alive to store the result in the chat it was started in. It keeps
   * writing its `run-step` frames into its left run (when the composer gives it one); every other frame
   * it still sends is dropped. Stop is different: it ends the request (`stop`).
   */
  detach: () => void;
  /**
   * Reset state for a new run. Called by start() automatically before each
   * new send; can also be called externally (e.g. on error recovery).
   * Clears error, coldStart, streamingText.
   */
  reset: () => void;
  /**
   * Convert the in-flight assistant turn to a MarkdownBlock array for rendering
   * via MessageBlocks. Returns [] when streamingText is empty. Flag on, once a result
   * card has landed, only the text streamed after it (F-1), so it can return [] while
   * only pre-card words exist.
   */
  toBlocks: () => MarkdownBlock[];
}

/** How long Stop waits for the route to hear of it before the request is aborted anyway. */
const STOP_TELL_MS = 1500;

/**
 * A send's turn id, a uuid v4. `crypto.randomUUID` exists only in a secure context (https,
 * localhost); a phone on the LAN over http has `getRandomValues` alone, so the same layout is built
 * from it there.
 */
function newTurnId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useChatStream(streamOpts: StreamHookOptions = {}): UseChatStreamReturn {
  const [streamingText, setStreamingText] = useState('');
  // Skill card-blocks + stages from a chat-as-agent dispatch (CHAT_AGENT_DISPATCH). Empty on a
  // plain chat turn — these paths only fire when the route ran a skill (event: block / stage).
  const [streamingBlocks, setStreamingBlocks] = useState<unknown[]>([]);
  const [stages, setStages] = useState<StageState[]>([]);
  // The run's checkpoints (`run-step` frames). Not `step` / `stepsRef` below: those are the live line's.
  const [steps, setSteps] = useState<RunStep[]>([]);
  /**
   * The artifacts this run has touched so far (`evidence` SSE frame) — the proven outliers it is
   * grounded on, or the post it resolved. Feeds the loading spine's evidence rail. Cleared at the
   * start of every run so a new send can never inherit the last one's sources.
   */
  const [evidence, setEvidence] = useState<RunEvidence | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [dispatchedSkill, setDispatchedSkill] = useState<string | null>(null);
  const [preGuess, setPreGuess] = useState<string | null>(null);
  // Phase 5 (Task 2): the refresh channel. NOT reset by start()/reset() (see the return-type
  // docstring) — a revision is a durable fact, not this-turn's live render state.
  const [revisedSheets, setRevisedSheets] = useState<
    Array<{ blueprintId: string; variant: number; nonce: number }>
  >([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const [turnId, setTurnId] = useState<string | null>(null);
  const [resumeOf, setResumeOf] = useState<string | null>(null);
  const [replaces, setReplaces] = useState<string | null>(null);
  const chosenRef = useRef<string | null>(null);
  const [cutOffTurnId, setCutOffTurnId] = useState<string | null>(null);
  const [runs, setRuns] = useState(0);
  const [coldStart, setColdStart] = useState(false);
  // Sticky session-level flag — set once when coldStart fires, never reset (D-08).
  const [nudgeShown, setNudgeShown] = useState(false);

  // The in-flight request's controller; null once its stream has ended, so Stop can tell a run it
  // cut short from one that was already over.
  const abortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  // The last start()'s arguments, so Retry replays the run the creator asked for.
  const lastCallRef = useRef<Parameters<UseChatStreamReturn['start']> | null>(null);
  // The latest run's turn id, for Stop to name to the route; and the turn the route cut off, for
  // Retry to continue (refs: both are read in callbacks, not drawn).
  const turnIdRef = useRef<string | null>(null);
  const cutOffRef = useRef<string | null>(null);
  // Ref copies so block/stage events patch without a stale closure (mirrors use-ideas-stream).
  const blocksRef = useRef<unknown[]>([]);
  const stagesRef = useRef<StageState[]>([]);
  const [step, setStep] = useState<ActiveStep | null>(null);
  // The steps still running, in start order; the last is the one the turn shows.
  const stepsRef = useRef<StepFrame[]>([]);
  // Flag on (step progress §4.5): where the text stood when the first card landed; the words before it go.
  const [cardTextAt, setCardTextAt] = useState<number | null>(null);
  const cardTextAtRef = useRef<number | null>(null);
  // The run's text answers the creator's side question (the `predispatch` frame's `sideAnswer`, CHAT_ROUTER):
  // `toBlocks` marks it, so the live turn draws it under the cards as the stored turn does.
  const [sideAnswer, setSideAnswer] = useState(false);
  // Phase 5 (Task 2): revisedSheets accumulator + the per-blueprintId nonce counter. Both persist
  // for the life of the hook instance — never reset by start()/reset() — so a nonce keeps
  // incrementing correctly even across turns, and the append-only log never loses an earlier bump.
  const revisedSheetsRef = useRef<Array<{ blueprintId: string; variant: number; nonce: number }>>([]);
  const revisedNonceRef = useRef<Record<string, number>>({});

  // The let-go machinery (`use-let-go-run`): each request's number and liveness, a thread switch or an
  // unmount letting the run go on in the background, and the mount effect that owns `isMountedRef`.
  const letGo = useLetGoRun(abortRef, isMountedRef, { setSteps, onLeave: streamOpts.onLeave });

  // Keep a ref copy of accumulated text to avoid stale closures during streaming
  const textRef = useRef('');

  /** The turn's step, from the steps still running: the latest, without its wire fields. */
  const showStep = useCallback(() => {
    const last = stepsRef.current[stepsRef.current.length - 1];
    setStep(last ? { kind: last.kind, ...(last.detail ? { detail: last.detail } : {}) } : null);
  }, []);

  const reset = useCallback(() => {
    setStreamingText('');
    setStreamingBlocks([]);
    setStages([]);
    setSteps([]);
    setEvidence(null);
    setWarnings([]);
    setDispatchedSkill(null);
    setPreGuess(null);
    setIsStreaming(false);
    setError(null);
    setIsDone(false);
    setIsStopped(false);
    setColdStart(false);
    setTurnId(null);
    setResumeOf(null);
    setReplaces(null);
    setCutOffTurnId(null);
    cutOffRef.current = null;
    textRef.current = '';
    blocksRef.current = [];
    stagesRef.current = [];
    stepsRef.current = [];
    setStep(null);
    cardTextAtRef.current = null;
    setCardTextAt(null);
    setSideAnswer(false);
  }, []);

  const stop = useCallback(() => {
    const inFlight = abortRef.current;
    const stoppedTurn = turnIdRef.current;
    // No longer the run in flight: its reader drops every frame still on its way (`ours`, in start).
    abortRef.current = null;
    if (isMountedRef.current) {
      setIsStreaming(false);
      if (inFlight) setIsStopped(true);
      stepsRef.current = [];
      setStep(null);
    }
    if (!inFlight) return;
    // Rule 1: the route must learn it was a Stop before it sees the disconnect, or it takes the
    // disconnect for the creator leaving and finishes the turn (rule 3). Bounded: a slow or lost stop
    // call never holds the abort for more than STOP_TELL_MS.
    let bound: ReturnType<typeof setTimeout> | undefined;
    const told = stoppedTurn
      ? Promise.race([
          tellChatStop(stoppedTurn),
          new Promise<void>((resolve) => {
            bound = setTimeout(resolve, STOP_TELL_MS);
          }),
        ])
      : Promise.resolve();
    void told.then(() => {
      clearTimeout(bound);
      inFlight.abort();
    });
  }, []);

  // A thread switch lets the run go on in the background (see the interface): its request is left
  // open and its number retired, so its reader writes its later steps into its left run and drops
  // every other frame still to come.
  const detach = letGo.detach;

  const start = useCallback(async (
    ask: string,
    platform: string,
    skill?: string,
    opts?: { anchor?: string; cards?: string[]; resumeOf?: string; replaces?: string; answer?: AskAnswerProps },
  ): Promise<ChatStartOutcome> => {
    // Abort any prior in-flight stream
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // This request's number and liveness (`use-let-go-run`): once let go, it keeps writing its `run-step`
    // frames into its left run and every other frame it still sends is dropped, so it reaches its end
    // without touching the next chat's run.
    const { gen, isLive, steps: feed } = letGo.begin();
    // Still the run on screen: live (not let go, and no newer run) and not stopped. Stop takes the
    // request out of `abortRef` at once but aborts it only once the route has heard (`stop`), so
    // frames still arriving in between are read and dropped: the turn keeps what was on screen.
    const ours = () => isLive() && abortRef.current === controller;
    // Still worth decoding: the run on screen, or a run let go into a left run (never one stopped here).
    const keeps = () => ours() || (!isLive() && feed.wanted());
    lastCallRef.current = [ask, platform, skill, opts];
    // The turn's id (spec §4.1): minted here, posted with the ask; the `meta` frame confirms it.
    let runTurnId = newTurnId();
    turnIdRef.current = runTurnId;
    cutOffRef.current = null;
    const resuming = opts?.resumeOf ?? null;
    const replacing = opts?.replaces ?? null;
    const chosen = resuming ? null : chosenRef.current;
    // Its turn's line stops offering Retry the rest from now: one tap, one resume.
    if (resuming) noteResumeSent(resuming);

    // Reset state for a new run (clears error, coldStart, streamingText, dispatch blocks/stages)
    setStreamingText('');
    setStreamingBlocks([]);
    setStages([]);
    setEvidence(null);
    setWarnings([]);
    setDispatchedSkill(null);
    setPreGuess(null);
    setError(null);
    setIsDone(false);
    setIsStopped(false);
    setColdStart(false);
    setTurnId(runTurnId);
    setResumeOf(resuming);
    setReplaces(opts?.replaces ?? null);
    setCutOffTurnId(null);
    setIsStreaming(true);
    setRuns((r) => r + 1);
    textRef.current = '';
    blocksRef.current = [];
    stagesRef.current = [];
    stepsRef.current = [];
    setStep(null);
    cardTextAtRef.current = null;
    setCardTextAt(null);
    setSideAnswer(false);
    // Set by the route's `error` frame when it saved the turn as cut off (spec §4.5): only then is
    // there a turn for Retry to continue.
    let cutOff = false;

    try {
      // CRITICAL: fetch + getReader, NOT EventSource (POST needs a body — BLOCKER-1).
      const res = await fetch('/api/tools/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `skill` is omitted entirely when absent, so a typed send is byte-identical to before.
        // Stage B riders (anchor/cards) travel only when present — and only mean anything to a
        // one-brain server beside a `skill`.
        body: JSON.stringify({
          ask,
          platform,
          turnId: runTurnId,
          ...(resuming ? { resumeOf: resuming } : {}),
          ...(replacing ? { replaces: replacing } : {}),
          ...(chosen ? { chosen } : {}),
          ...(skill ? { skill } : {}),
          ...(opts?.anchor ? { anchor: opts.anchor } : {}),
          ...(opts?.cards && opts.cards.length > 0 ? { cards: opts.cards } : {}),
          ...(opts?.answer ? { answer: opts.answer } : {}),
        }),
        signal: controller.signal,
      });

      if (res.status === 409 && (resuming || replacing)) {
        // A refused resume or replacement. Nothing to resume (already continued, not the latest
        // cut-off turn, dispatch off) or nothing to replace (no longer the last turn): no error.
        // Ended as done, so the fold reads the thread and the stored turn decides what it shows;
        // a resumed turn's line already offers no Retry the rest (`noteResumeSent`, above).
        if (ours()) setIsDone(true);
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Chat request failed' }));
        // Two 402s reach this hook. The turn's own (the usd meter refusing a plain chat turn) is an
        // ordinary HTTP status, read here beside the 401 while the real status is in scope. A
        // dispatched skill's refusal comes mid-stream, where the route cannot answer 402, so it
        // arrives as data in the `credit-wall` SSE frame, read in the loop below.
        if (reportSession401(res.status)) throw new SessionExpiredRefusal();
        // Under the weekly dollar meter a plain chat turn can be refused before its stream starts (402, nothing
        // saved). The ONE wall listener draws the dialog; the turn ends as a refused resume does, with no error
        // line under the modal. (A skill refused MID-turn still arrives as the `credit-wall` frame below.)
        if (reportCredit402(res.status, err)) {
          // The route refuses before it writes the resume marker: the resume was never consumed, so its
          // turn's line keeps offering Retry the rest.
          if (resuming) forgetResumeSent(resuming);
          // Still the run on screen: the caller puts its ask back (`start`'s outcome). A run stopped or let go
          // meanwhile is that run's to show.
          if (!ours()) return;
          setIsDone(true);
          return 'refused';
        }
        throw new Error((err as { error?: string }).error ?? 'Chat request failed');
      }
      if (!res.body) throw new Error('No response body');

      // ── SSE body reader (mirrors use-hooks-stream.ts SSE loop) ──────────────
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!keeps()) continue; // stopped, or let go into no left run: read on to the end, draw nothing
        buffer += decoder.decode(value, { stream: true });

        // Frames are delimited by \n\n (SSE spec)
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const frameLines = frame.split('\n');
          let eventType = 'message';
          let dataLine = '';
          for (const fLine of frameLines) {
            if (fLine.startsWith('event: ')) eventType = fLine.slice(7).trim();
            else if (fLine.startsWith('data: ')) dataLine = fLine.slice(6);
          }
          if (!dataLine) continue;

          let data: Record<string, unknown>;
          try {
            data = JSON.parse(dataLine) as Record<string, unknown>;
          } catch {
            continue; // malformed JSON — skip frame
          }

          // The run's checkpoints (spec 2026-12-07 §3): drawn while ours; a run let go keeps writing them to
          // its left run. Not the live line's `step` frame, read below as before.
          if (eventType === 'run-step') {
            feed.frame(data);
            continue;
          }
          if (!ours()) continue;

          if (eventType === 'meta') {
            // meta leads the stream — parse coldStart signal (D-08) and the turn's id: the one the
            // route stores the turn under, so Stop and Retry name that one.
            if (typeof data.turnId === 'string' && data.turnId) {
              runTurnId = data.turnId;
              turnIdRef.current = runTurnId;
              setTurnId(runTurnId);
            }
            const cs = data.coldStart === true;
            if (isLive()) {
              setColdStart(cs);
              // nudgeShown is sticky — once set, never cleared (session-level gate)
              if (cs) setNudgeShown(true);
            }

          } else if (eventType === 'token') {
            // Accumulate token deltas into streaming text
            const delta = typeof data.delta === 'string' ? data.delta : '';
            if (delta) {
              textRef.current += delta;
              if (isLive()) setStreamingText(textRef.current);
            }

          } else if (eventType === 'block') {
            // Chat-as-agent (CHAT_AGENT_DISPATCH): a dispatched skill's card-block. Append in
            // arrival order; MessageBlocks re-validates each on render (unknown/invalid → placeholder).
            const block = (data as { block?: unknown }).block;
            if (block !== undefined) {
              blocksRef.current = [...blocksRef.current, block];
              // Flag on (step progress §4.5): the first card ends the narration before it, as the save does.
              const type = (block as { type?: unknown } | null)?.type;
              if (NEW_LOOK_ENABLED && cardTextAtRef.current === null && typeof type === 'string' && RESULT_TYPES.has(type)) {
                cardTextAtRef.current = textRef.current.length;
                if (isLive()) setCardTextAt(cardTextAtRef.current);
              }
              if (isLive()) setStreamingBlocks([...blocksRef.current]);
            }

          } else if (eventType === 'credit-wall') {
            // A skill the agent tried to dispatch was refused by the credit gate. The route cannot
            // answer 402 mid-stream, so it forwards the refusal body here and the ONE wall listener
            // draws the dialog — identical to hitting the same wall on the skill's own route. The
            // model also relays a sentence in the same turn; the dialog is what carries the upgrade
            // door, and without it a refusal in chat would be a dead end with nothing to act on.
            // This is a dispatched skill's wall carried as DATA inside a 200 stream, not a response
            // status: the turn's own HTTP 402 (above, beside the 401 check) is the response-status
            // wall. So the payload is checked and raised directly, never as `reportCredit402(402, …)`.
            const quota = (data as { quota?: unknown }).quota;
            if (isCreditQuotaExceeded(quota)) raiseCreditWall(quota);

          } else if (eventType === 'predispatch') {
            // Stage B (B3): the route's pre-router frame, BEFORE the agent loop starts.
            // certain:true = a chip/CTA pinned the skill and round 1 WILL call it — seed the
            // full capsule now (same treatment as `dispatch`, which still follows and wins).
            // certain:false = a heuristic guess on a typed ask — a hint only, never the capsule.
            const skill = typeof data.skill === 'string' ? data.skill : '';
            if (skill && isLive()) {
              if (data.certain === true) {
                setDispatchedSkill(skill);
                if (data.sideAnswer === true) setSideAnswer(true);
              } else setPreGuess(skill);
            }

          } else if (eventType === 'dispatch') {
            // The agent committed to a skill run (the run-capsule seam). Arrives BEFORE the first
            // stage event. A SECOND dispatch in one turn starts a fresh spine: clear the live
            // stages so run 2's plan isn't overlaid on run 1's finished steps.
            const skill = typeof data.skill === 'string' ? data.skill : '';
            if (skill && isLive()) {
              stagesRef.current = [];
              setStages([]);
              setEvidence(null);
              setDispatchedSkill(skill);
              setPreGuess(null); // the real commitment replaces the hint
            }

          } else if (eventType === 'revised') {
            // Phase 5 (Task 2): revise_remix's free-tool side channel. A missing/non-string
            // blueprintId means a malformed frame — never turned into a signal (nothing to refetch).
            const blueprintId = typeof data.blueprintId === 'string' ? data.blueprintId : '';
            const variant = typeof data.variant === 'number' ? data.variant : 0;
            if (blueprintId) {
              const nextNonce = (revisedNonceRef.current[blueprintId] ?? 0) + 1;
              revisedNonceRef.current = { ...revisedNonceRef.current, [blueprintId]: nextNonce };
              revisedSheetsRef.current = [
                ...revisedSheetsRef.current,
                { blueprintId, variant, nonce: nextNonce },
              ];
              if (isLive()) setRevisedSheets([...revisedSheetsRef.current]);
            }

          } else if (eventType === 'warning') {
            // The dispatched runners' real warnings (Stage A) — same event shape the
            // dedicated skill routes emit ({ warnings: string[] }).
            const w = (data as { warnings?: unknown }).warnings;
            if (Array.isArray(w) && isLive()) {
              setWarnings(w.filter((x): x is string => typeof x === 'string'));
            }

          } else if (eventType === 'evidence') {
            // Real artifacts, mid-run. parseRunEvidence is total (null on anything malformed)
            // because a throw inside this read loop would kill the whole stream — cards, receipt
            // and closing line with it — over a decorative thumbnail rail.
            const parsedEvidence = parseRunEvidence(data);
            if (parsedEvidence && isLive()) setEvidence(parsedEvidence);

          } else if (eventType === 'step') {
            // What the chat is doing (step progress §4.6). parseStepFrame is total: a malformed frame is
            // dropped, never thrown, since a throw here would end the whole turn.
            const frame = parseStepFrame(data);
            if (frame && isLive()) {
              if (frame.status === 'done') {
                stepsRef.current = stepsRef.current.filter((s) => s.id !== frame.id);
              } else if (stepsRef.current.some((s) => s.id === frame.id)) {
                stepsRef.current = stepsRef.current.map((s) => (s.id === frame.id ? { ...s, detail: frame.detail ?? s.detail } : s));
              } else {
                stepsRef.current = [...stepsRef.current, frame];
              }
              showStep();
            }

          } else if (eventType === 'stage') {
            // Dispatched skill's real pipeline phase — upsert by name, preserve first-seen order
            // (mirrors use-ideas-stream). Feeds the progress spine during a chat-run skill.
            const stageName = typeof data.name === 'string' ? data.name : '';
            const stageStatus = (data.status === 'active' || data.status === 'done')
              ? (data.status as StageState['status'])
              : 'pending';
            if (stageName) {
              const existing = stagesRef.current.find((s) => s.name === stageName);
              const updated = existing
                ? stagesRef.current.map((s) => (s.name === stageName ? { ...s, status: stageStatus } : s))
                : [...stagesRef.current, { name: stageName, status: stageStatus }];
              stagesRef.current = updated;
              if (isLive()) setStages([...updated]);
            }

          } else if (eventType === 'done') {
            if (isLive()) {
              setIsDone(true);
              stepsRef.current = [];
              setStep(null);
            }

          } else if (eventType === 'error') {
            // The turn broke (spec §4.5). One plain line, never the frame's own text. Its Retry
            // continues the turn only when the route saved it as cut off (`resumable`); otherwise
            // (dispatch off, or the save failed) there is nothing to continue and Retry asks again.
            cutOff = data.resumable === true;
            throw new Error(CUT_OFF_LINE);
          }
        }
      }
    } catch (err) {
      // A null result means draw nothing: an abort is the user's own Stop, not a failure. Nor does a
      // stopped run take an error that was on its way before the abort.
      const message = resolveRunError(err, 'Chat stream error');
      if (message === null) return;
      // A resume that failed (not refused: that returned above) leaves its turn to the stored rows.
      if (resuming) forgetResumeSent(resuming);
      if (!ours()) return;
      setError(message);
      if (cutOff) {
        cutOffRef.current = runTurnId;
        setCutOffTurnId(runTurnId);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      letGo.finish(gen);
      if (isLive()) {
        setIsStreaming(false);
        // Steps a round left open (it threw, or the stream ended early) end with the stream. Only when one
        // is showing: `step` is null whenever none runs, so a clear would be a no-op render.
        if (stepsRef.current.length > 0) {
          stepsRef.current = [];
          setStep(null);
        }
      }
    }
  }, [letGo, showStep]);

  const retry = useCallback(async () => {
    const last = lastCallRef.current;
    if (!last) return;
    const cut = cutOffRef.current;
    // A cut-off turn is continued under its own ask, chip and riders: the route keeps the chip only
    // when no card had landed (a resume after cards finishes in words).
    if (cut) {
      // A cut-off replacement is continued as the turn it made: its version already exists. A cut-off panel
      // answer too: its question row already holds the answer (Part 2), so the resume carries none.
      const { replaces: _replaced, answer: _answered, ...riders } = last[3] ?? {};
      await start(last[0], last[1], last[2], { ...riders, resumeOf: cut });
    } else await start(...last);
  }, [start]);

  /**
   * Convert the in-flight assistant turn to a single MarkdownBlock array.
   * Returns [] when streamingText is empty (idle or no tokens yet). Flag on, once a
   * result card has landed, only the text streamed after it (F-1), so it can return []
   * while only pre-card words exist.
   */
  const toBlocks = useCallback((): MarkdownBlock[] => {
    // Flag on: once a card landed, only the words after it (step progress §4.5; the save's F-1 rule).
    const text = cardTextAt === null ? streamingText : streamingText.slice(cardTextAt).trimStart();
    if (!text) return [];
    // The side question's answer carries the route's mark, as its stored row will (`partsOf` draws it under the cards).
    return [{ type: 'markdown', props: sideAnswer ? { text, sideAnswer: true } : { text } }];
  }, [streamingText, cardTextAt, sideAnswer]);

  return {
    streamingText,
    streamingBlocks,
    stages,
    steps,
    step,
    evidence,
    warnings,
    dispatchedSkill,
    preGuess,
    revisedSheets,
    isStreaming,
    error,
    turnId,
    resumeOf,
    replaces,
    chosenRef,
    cutOffTurnId,
    isDone,
    isStopped,
    runs,
    coldStart,
    nudgeShown,
    start,
    retry,
    stop,
    detach,
    reset,
    toBlocks,
  };
}
