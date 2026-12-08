'use client';

/**
 * useIdeasStream — SSE consumer for POST /api/tools/ideas (Plan 04, Task 2; updated Plan 05-04, Task 3).
 *
 * CRITICAL: uses fetch + res.body.getReader() (NOT EventSource).
 * EventSource is GET-only and cannot POST a body. This matches use-expert-chat.ts
 * (RESEARCH Pattern 3, BLOCKER-1).
 *
 * SSE event contract (Plan 05-04 additions in CAPS):
 *   event: STAGE   { name: string, status: "active"|"done" } — real pipeline stages (STUDIO-01)
 *   event: status  { message: string }       — "Generating ideas…" / "Scoring…"
 *   event: content { blocks: PartialCard[] } — card faces WITH scrollQuote (WARNING-4)
 *     NOTE: content event omits band/fraction — those arrive via score events.
 *   event: score   { seedHook, band, fraction, model } — per-card, fills band chip
 *   event: FOLLOWUP { text: string } — model-authored follow-up turn (D-03)
 *   event: done    { count: N }
 *   event: error   { message: string }
 *
 * Content-first pattern (IDEAS-02/D-04):
 *   1. Content event → render card faces (title, angle, whyItFits, scrollQuote, …)
 *      with a placeholder band ("Mixed") until the score event arrives.
 *   2. Score events → patch the matching card's band + fraction.
 *   3. The final card (after scoring) is a complete IdeaCardBlock prop shape.
 *
 * The streamed cards use a local PartialIdeaCard type (band/fraction may be
 * placeholder until scored). The IdeasThreadView renders these using the same
 * IdeaCardRenderer by passing fully-formed or "pending score" blocks.
 */

import { useCallback, useRef, useState } from 'react';
import { reportCredit402, CreditWallRefusal, isCreditWallRefusal } from '@/lib/billing/credit-wall';
import { reportSession401, SessionExpiredRefusal } from '@/lib/auth/session-expired';
import { resolveRunError } from '@/lib/net/run-failure';
import type { HookProof, IdeaCardBlock, PopulationAggregateBlock, ReactionPersona, CardTarget } from '@/lib/tools/blocks';
import { parseProofProp, parseGroundedProp, parseTargetProp, parsePopulationProp } from '@/lib/tools/blocks';
import type { StageState } from '@/components/thread/progress-checklist';
import { parseRunEvidence, type RunEvidence } from '@/lib/tools/evidence';
import type { IntentLens } from '@/lib/audience/intent-lens';
import { useLetGoRun, type StreamHookOptions } from '@/hooks/queries/use-let-go-run';
import type { RunStep } from '@/lib/tools/run-steps';

/**
 * Parse the `provenance` prop off the SSE face. Only the two known literals survive; anything else
 * (absent, malformed) → undefined ⇒ the card renders as a legacy MEASURED one (back-compat). Without
 * this the projected card's live face would claim a measurement it never ran (new call system).
 */
function parseProvenanceProp(raw: unknown): 'projected' | 'measured' | undefined {
  return raw === 'projected' || raw === 'measured' ? raw : undefined;
}

// ── Types ──────────────────────────────────────────────────────────────────────

/** Card as it arrives in the content event (band/fraction absent — filled by score events). */
export interface PartialIdeaCard {
  title: string;
  angle: string;
  whyItFits: string;
  mechanism: string;
  seedHook: string;
  needsTake: boolean;
  topic: string;
  take: string;
  format: string | null;
  scrollQuote: string;
  model: 'sim1-flash';
  // band/fraction: present after the matching score event; undefined until then
  band?: 'Strong' | 'Mixed' | 'Weak';
  fraction?: string;
  scored: boolean;
  // S3′: real per-persona reactions → named ambient Room cast live, pre-reload (Task B).
  personas?: ReactionPersona[];
  // §11f: the grounded receipt, streamed WITH the face. undefined on ungrounded/unattributed
  // cards (mirrors use-hooks-stream — the stream path must never drop proof).
  proof?: HookProof;
  // Did the RUN have sources, even if this card cited none? Drives the card's <NoSourceNote>.
  // Must be declared here, not merely passed: the live stream is the ONLY path on which the
  // half-attributed grid is visible, so a type that omits it would let the boundary drop it.
  grounded?: boolean;
  // PER-PERSONA GENERATION: WHO this idea was written for + how that person reacted. Same rule as
  // `grounded` above, and it is not a hypothetical — the identical prop was being dropped by the
  // hooks SSE emit (#298), so the target line could only ever appear AFTER a reload, never on the
  // live stream, which is the only path a user actually watches.
  target?: CardTarget;
  // AUDIENCE SIM v2 (Stage 2): the N-individual population projection → the Population·1,000 Sheet.
  // undefined on General/uncalibrated/uncharacterized runs. Same reload-only hazard as proof:
  // declared + parsed + carried through toBlocks so it renders live, not only after a reload.
  population?: PopulationAggregateBlock;
  // PROVENANCE (new Qwen call system, 2026-07-22): "projected" ⇒ the band/fraction is the writer's
  // generation-time estimate (no persona SIM ran), so the card reads in the conditional ("would
  // react") + tags "projected". Absent ⇒ MEASURED (legacy). Same reload-only hazard as proof —
  // declared + parsed + carried through toBlocks, or the LIVE card claims a measurement it never ran.
  provenance?: 'projected' | 'measured';
}

export interface UseIdeasStreamReturn {
  /** Cards streamed in-flight (partial until scored). Empty when idle/complete. */
  streamingCards: PartialIdeaCard[];
  /** Human-readable status message from the status event. */
  statusMessage: string | null;
  /** Run-level degrade notices from the `warning` SSE event ([] on a clean run). */
  warnings: string[];
  /** True while the SSE stream is active. */
  isStreaming: boolean;
  /** Error string if the stream or route failed. */
  error: string | null;
  /** True once the stream has completed (done event received). */
  isDone: boolean;
  /**
   * The creator pressed Stop while this run's request was out. A stopped run is still a run: its
   * turn (the creator's message above it) stays on screen even when Stop came before a single
   * stage or card, as it does for a run stopped mid-way. Cleared by the next start and by reset().
   */
  isStopped: boolean;
  /**
   * How many runs this stream has started (a refine and a retry each count). A new number is a new
   * run even when no render saw it streaming: a request refused at once ends in the render it began in.
   */
  runs: number;
  /** The SSE stream has closed — everything the run will ever persist is on disk. */
  isClosed: boolean;
  /** Pipeline stages — populated by SSE stage events (STUDIO-01 / Plan 05-04). Ephemeral: shown during streaming. */
  stages: StageState[];
  /**
   * The run's steps (`run-step` SSE frames, spec 2026-12-07 §3): each checkpoint the server reported,
   * upserted by id. Cleared by every start and by reset(). A run let go keeps writing them to its left run
   * instead. (Not the chat's `step`, its live line, which stays as it is.)
   */
  steps: RunStep[];
  /**
   * The real artifacts this run touched mid-flight (`evidence` SSE frame): the proven outlier
   * videos it is grounded on, or the post it resolved. Rendered by the loading spine's evidence
   * rail (run-evidence.tsx). null on a run that produced none — an ungrounded generation, a
   * resolve that returned no handle and no cover — and the rail then renders nothing.
   */
  evidence: RunEvidence | null;
  /** Model-authored follow-up text from the followup SSE event (D-03 / Plan 05-04). */
  followupText: string | null;
  /**
   * True when the server signalled (via the `outliers` SSE event) that a live scrape could find
   * proven outliers this run couldn't. Drives the "Find new outliers" affordance. Cleared at the
   * start of every run; false on a clean grounded run or a platform that can't be scraped.
   */
  outliersAvailable: boolean;
  /**
   * Start the Ideas stream. Call from the composer Idea send.
   * ask: empty string → Auto mode; non-empty → seeded mode.
   * Re-exposed as the retry entry point for the skill-run error state (W2).
   *
   * opts.allowScrape authorizes a live outlier scrape for THIS run (explicit spend) — set only by
   * findOutliers(), never by a normal send.
   */
  start: (ask: string, platform: string, intent?: IntentLens, opts?: { allowScrape?: boolean }) => Promise<void>;
  /**
   * Re-run the LAST ideas send with a live outlier scrape authorized (allowScrape: true) — the
   * "Find new outliers" action. Scrapes fresh proven outliers on the same subject and write-throughs
   * them into the cache (so the next normal run is grounded free). No-op before the first run.
   */
  findOutliers: () => Promise<void>;
  /**
   * Start a scoped refine re-run via /api/tools/refine (Plan 05-05 / D-04).
   * Consumes the refine SSE into the same streaming state as start() so the new
   * freshly-SIM-scored card renders inline with its own band chip. A failed refine
   * surfaces through this hook's error state → the Plan-04 SkillRunError surface.
   * NEVER called on render — only on explicit user send (D-05).
   */
  startRefine: (body: { skill: 'idea'; instruction: string; anchor: string; cardRef?: number; platform?: string }) => Promise<void>;
  /**
   * Replay the last call exactly as it was made (the failed turn's Retry): a send with its ask,
   * platform and intent, a refine as that refine, "Find new outliers" with its scrape. No-op before
   * the first call.
   */
  retry: () => Promise<void>;
  /** Abort the in-flight stream. */
  stop: () => void;
  /**
   * Let go of the request in flight without ending it (a thread switch): it runs to its end in the
   * background, so its route stays alive to store the result in the chat it was started in. It keeps
   * writing its `run-step` frames into its left run (when the composer gives it one); every other frame
   * it still sends is dropped. Stop is different: it ends the request (`stop`).
   */
  detach: () => void;
  /** Reset state for a new run. */
  reset: () => void;
  /**
   * Convert streaming cards to full IdeaCardBlock shapes for rendering via
   * IdeaCardRenderer. Cards with no score yet use "Mixed" + "" as placeholders.
   */
  toBlocks: () => IdeaCardBlock[];
}

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useIdeasStream(streamOpts: StreamHookOptions = {}): UseIdeasStreamReturn {
  const [streamingCards, setStreamingCards] = useState<PartialIdeaCard[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const [runs, setRuns] = useState(0);
  /**
   * THE STREAM IS CLOSED — the server has finished sending, not merely finished the CARDS.
   *
   * `isDone` fires on the `done` event, which every generative route emits BEFORE its closing
   * line (S2: unblock the UI early). The route then persists that line as a trailing markdown
   * message and only THEN closes. So `isDone` is "the work is over" and this is "there is nothing
   * more coming" — and only the second one means the whole turn is on disk.
   *
   * The composer folds the live run into the persisted thread on THIS, so one reload collects the
   * outro too. Folding on `isDone` needed a second reload per run to pick it up afterwards.
   *
   * Set in `finally`, so an abort or a throw closes it just as a clean end does — a fold that
   * waits on a signal only the happy path emits is a fold that never runs.
   */
  const [isClosed, setIsClosed] = useState(false);
  // Plan 05-04 additions: stage checklist + model follow-up text (STUDIO-01/02)
  const [stages, setStages] = useState<StageState[]>([]);
  const [steps, setSteps] = useState<RunStep[]>([]);
  /**
   * The artifacts this run has touched so far (`evidence` SSE frame) — the proven outliers it is
   * grounded on, or the post it resolved. Feeds the loading spine's evidence rail. Cleared at the
   * start of every run so a new send can never inherit the last one's sources.
   */
  const [evidence, setEvidence] = useState<RunEvidence | null>(null);
  const [followupText, setFollowupText] = useState<string | null>(null);
  const [outliersAvailable, setOutliersAvailable] = useState(false);

  // The in-flight request's controller; null once its stream has ended, so Stop can tell a run it
  // cut short from one that was already over.
  const abortRef = useRef<AbortController | null>(null);
  // The last call as it was made, so Retry replays the run the creator asked for.
  const lastCallRef = useRef<
    | { kind: 'start'; args: Parameters<UseIdeasStreamReturn['start']> }
    | { kind: 'refine'; body: Parameters<UseIdeasStreamReturn['startRefine']>[0] }
    | null
  >(null);
  const isMountedRef = useRef(true);
  // The last normal send's args, so findOutliers() can replay the SAME subject with a scrape
  // authorized. The scrape query is derived from the ask, so replaying "" (Auto) would scrape on
  // the niche only — we must re-send the real ask/platform/intent.
  const lastRunRef = useRef<{ ask: string; platform: string; intent?: IntentLens } | null>(null);

  // The let-go machinery (`use-let-go-run`): each request's number and liveness, a thread switch or an
  // unmount letting the run go on in the background, and the mount effect that owns `isMountedRef`.
  const letGo = useLetGoRun(abortRef, isMountedRef, { setSteps, onLeave: streamOpts.onLeave });

  // Keep a ref copy of streamingCards so score events can patch without stale closure
  const cardsRef = useRef<PartialIdeaCard[]>([]);
  // Ref copy of stages so the upsert can patch without stale closure
  const stagesRef = useRef<StageState[]>([]);

  const reset = useCallback(() => {
    setStreamingCards([]);
    setStatusMessage(null);
    setWarnings([]);
    setIsStreaming(false);
    setError(null);
    setIsDone(false);
    setIsStopped(false);
    setIsClosed(false);
    setStages([]);
    setSteps([]);
    setEvidence(null);
    setFollowupText(null);
    setOutliersAvailable(false);
    cardsRef.current = [];
    stagesRef.current = [];
  }, []);

  const stop = useCallback(() => {
    const inFlight = abortRef.current;
    inFlight?.abort();
    abortRef.current = null;
    if (isMountedRef.current) {
      setIsStreaming(false);
      if (inFlight) setIsStopped(true);
    }
  }, []);

  // A thread switch lets the run go on in the background (see the interface): its request is left
  // open and its number retired, so its reader writes its later steps into its left run and drops
  // every other frame still to come.
  const detach = letGo.detach;

  const start = useCallback(async (
    ask: string,
    platform: string,
    intent?: IntentLens,
    opts?: { allowScrape?: boolean },
  ) => {
    // Abort any prior in-flight stream
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // This request's number and liveness (`use-let-go-run`): once let go, it keeps writing its `run-step`
    // frames into its left run and every other frame it still sends is dropped, so it reaches its end
    // without touching the next chat's run.
    const { gen, isLive, steps: feed } = letGo.begin();
    lastCallRef.current = { kind: 'start', args: [ask, platform, intent, opts] };

    // Remember this send so findOutliers() can replay the SAME subject with a scrape authorized.
    // The allowScrape flag itself is NOT stored — each findOutliers() sets it explicitly.
    lastRunRef.current = { ask, platform, intent };

    // Reset state for a new run
    setStreamingCards([]);
    setStatusMessage(null);
    setWarnings([]);
    setError(null);
    setIsDone(false);
    setIsClosed(false);
    setIsStopped(false);
    setIsStreaming(true);
    setRuns((r) => r + 1);
    setStages([]);
    setEvidence(null);
    setFollowupText(null);
    setOutliersAvailable(false);
    cardsRef.current = [];
    stagesRef.current = [];

    try {
      // CRITICAL: fetch + getReader, NOT EventSource (POST needs a body — BLOCKER-1).
      const res = await fetch('/api/tools/ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // allowScrape rides the body ONLY when explicitly authorized (findOutliers) — a normal send
        // omits it, so the route's `body.allowScrape === true` check keeps the scrape off by default.
        body: JSON.stringify({
          ask,
          platform,
          ...(intent ? { intent } : {}),
          ...(opts?.allowScrape ? { allowScrape: true } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Ideas request failed' }));
        // 401 first — it is not a 402, and each check then reads only its own status. The
        // refusal's flag carries the cause to this turn's copy (lib/net/run-failure.ts).
        if (reportSession401(res.status)) throw new SessionExpiredRefusal();
        if (reportCredit402(res.status, err)) {
          // The wall dialog is up (CreditWallListener) and it IS the UI: unwind without drawing an
          // inline error under it (see CreditWallRefusal — the old throw put a futile retry there).
          throw new CreditWallRefusal(err.message);
        }
        throw new Error((err as { error?: string }).error ?? 'Ideas request failed');
      }
      if (!res.body) throw new Error('No response body');

      // ── SSE body reader (mirrors use-expert-chat.ts SSE loop) ───────────────
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!feed.wanted()) continue; // let go, kept by no left run: read on to the end, draw nothing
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

          // The run's steps (spec 2026-12-07 §3): drawn while live; a run let go keeps writing them to its
          // left run (`left-runs`) and draws nothing else.
          if (eventType === 'run-step') {
            feed.frame(data);
            continue;
          }
          if (!isLive()) continue;

          if (eventType === 'evidence') {
            // Real artifacts, mid-run. parseRunEvidence is total (null on anything malformed)
            // because a throw inside this read loop would kill the whole stream — cards, receipt
            // and closing line with it — over a decorative thumbnail rail.
            const parsedEvidence = parseRunEvidence(data);
            if (parsedEvidence && isLive()) setEvidence(parsedEvidence);

          } else if (eventType === 'stage') {
            // Upsert stage by name — preserve order of first appearance (STUDIO-01)
            const stageName = typeof data.name === 'string' ? data.name : '';
            const stageStatus = (data.status === 'active' || data.status === 'done')
              ? data.status as StageState['status']
              : 'pending';
            if (stageName) {
              const existing = stagesRef.current.find((s) => s.name === stageName);
              let updated: StageState[];
              if (existing) {
                updated = stagesRef.current.map((s) =>
                  s.name === stageName ? { ...s, status: stageStatus } : s,
                );
              } else {
                updated = [...stagesRef.current, { name: stageName, status: stageStatus }];
              }
              stagesRef.current = updated;
              if (isLive()) setStages([...updated]);
            }

          } else if (eventType === 'followup') {
            // Model-authored follow-up turn (D-03)
            const text = typeof data.text === 'string' ? data.text : null;
            if (text && isLive()) setFollowupText(text);
          } else if (eventType === 'warning') {
            // Run-level degrade notices (mirrors use-hooks-stream). The route has emitted these
            // since grounding shipped; this branch is what reads them at the glass.
            const list = Array.isArray(data.warnings)
              ? data.warnings.filter((w: unknown): w is string => typeof w === 'string')
              : [];
            if (list.length > 0 && isLive()) setWarnings(list);

          } else if (eventType === 'status') {
            const msg = typeof data.message === 'string' ? data.message : null;
            if (isLive()) setStatusMessage(msg);

          } else if (eventType === 'outliers') {
            // The server says a live scrape could find proven outliers this run couldn't. Flip the
            // flag that drives the "Find new outliers" affordance. Only ever true here — the server
            // is the sole authority on whether a scrape would actually do anything.
            if (data.available === true && isLive()) setOutliersAvailable(true);

          } else if (eventType === 'content') {
            // content event: card faces WITH scrollQuote; band/fraction absent until score
            const rawBlocks = Array.isArray(data.blocks) ? data.blocks : [];
            const cards: PartialIdeaCard[] = rawBlocks
              .map((b: unknown) => {
                const block = b as Record<string, unknown>;
                const props = (block.props ?? {}) as Record<string, unknown>;
                return {
                  title: String(props.title ?? ''),
                  angle: String(props.angle ?? ''),
                  whyItFits: String(props.whyItFits ?? ''),
                  mechanism: String(props.mechanism ?? ''),
                  seedHook: String(props.seedHook ?? ''),
                  needsTake: Boolean(props.needsTake),
                  topic: String(props.topic ?? ''),
                  take: String(props.take ?? ''),
                  format: props.format === null ? null : (props.format ? String(props.format) : null),
                  scrollQuote: String(props.scrollQuote ?? ''),
                  model: 'sim1-flash' as const,
                  scored: false,
                  personas: Array.isArray(props.personas)
                    ? (props.personas as ReactionPersona[])
                    : undefined,
                  proof: parseProofProp(props.proof), // §11f: receipt arrives with the face
                  grounded: parseGroundedProp(props.grounded), // run had sources, even if this card cited none
                  target: parseTargetProp(props.target), // who this idea was written for + how they reacted
                  population: parsePopulationProp(props.population), // Sim v2: N-individual projection → Population·1,000 Sheet
                  // new call system: "projected" rides the face → honest "would react", not measured.
                  provenance: parseProvenanceProp(props.provenance),
                };
              })
              .filter((c: PartialIdeaCard) => c.title.length > 0);

            cardsRef.current = cards;
            if (isLive()) setStreamingCards([...cards]);

          } else if (eventType === 'score') {
            // score event: patch the matching card (match by seedHook)
            // WR-04: mirror the correct logic from startRefine and use-hooks-stream.
            // The previous code used `|| !c.scored` in the hadMatch branch, which
            // stamped one band onto ALL unscored cards when there was a seedHook match.
            const scoreSeedHook = typeof data.seedHook === 'string' ? data.seedHook : '';
            const band = (['Strong', 'Mixed', 'Weak'] as const).find((b) => b === data.band) ?? 'Mixed';
            const fraction = typeof data.fraction === 'string' ? data.fraction : '';

            const hadMatch = cardsRef.current.some((c) => c.seedHook === scoreSeedHook);
            let patched: PartialIdeaCard[];
            if (hadMatch) {
              // Only patch the specific matching card that hasn't been scored yet
              patched = cardsRef.current.map((c) =>
                c.seedHook === scoreSeedHook && !c.scored
                  ? { ...c, band, fraction, scored: true }
                  : c,
              );
            } else {
              // No seedHook match — apply to first unscored card (order fallback)
              let applied = false;
              patched = cardsRef.current.map((c) => {
                if (!c.scored && !applied) { applied = true; return { ...c, band, fraction, scored: true }; }
                return c;
              });
            }
            cardsRef.current = patched;
            if (isLive()) setStreamingCards([...patched]);

          } else if (eventType === 'done') {
            // S2: unblock the UI on `done` rather than on stream-close. The server now
            // emits `done` BEFORE the follow-up chat turn, then keeps the SSE open to
            // stream the followup. Flipping isStreaming here clears the progress checklist
            // + re-enables the composer immediately; the read loop below keeps consuming
            // until the server closes the stream, so the followup event still lands and
            // renders inline (gated on followupText && !isStreaming).
            if (isLive()) {
              setIsDone(true);
              setStatusMessage(null);
    setWarnings([]);
              setIsStreaming(false);
            }

          } else if (eventType === 'error') {
            const msg = typeof data.message === 'string' ? data.message : 'Ideas error';
            throw new Error(msg);
          }
        }
      }
    } catch (err) {
      // The credit wall is already up and owns this refusal — an inline error under the modal
      // would offer a retry that gets the same 402 (see CreditWallRefusal). `finally` still resets.
      if (isCreditWallRefusal(err)) return;
      // null ⇒ draw nothing (an abort is the user's own Stop, not a failure).
      const message = resolveRunError(err, 'Ideas stream error');
      if (message === null) return;
      if (isLive()) setError(message);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      letGo.finish(gen);
      if (isLive()) {
        setIsStreaming(false);
        setIsClosed(true);
      }
    }
  }, [letGo]);

  /**
   * Scoped refine re-run (Plan 05-05 / D-04).
   * POSTs to /api/tools/refine and consumes the SSE into the same streaming state.
   * A failed refine sets error → the Plan-04 SkillRunError surface renders for retry.
   * NEVER called on render — only on explicit user send (D-05).
   */
  const findOutliers = useCallback(async () => {
    const last = lastRunRef.current;
    if (!last) return;
    await start(last.ask, last.platform, last.intent, { allowScrape: true });
  }, [start]);

  const startRefine = useCallback(async (
    body: { skill: 'idea'; instruction: string; anchor: string; cardRef?: number; platform?: string },
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // This request's number and liveness (`use-let-go-run`): once let go, it keeps writing its `run-step`
    // frames into its left run and every other frame it still sends is dropped, so it reaches its end
    // without touching the next chat's run.
    const { gen, isLive, steps: feed } = letGo.begin();
    lastCallRef.current = { kind: 'refine', body };

    setStreamingCards([]);
    setStatusMessage(null);
    setWarnings([]);
    setError(null);
    setIsDone(false);
    setIsClosed(false);
    setIsStopped(false);
    setIsStreaming(true);
    setRuns((r) => r + 1);
    setStages([]);
    setEvidence(null);
    setFollowupText(null);
    setOutliersAvailable(false);
    cardsRef.current = [];
    stagesRef.current = [];

    try {
      const res = await fetch('/api/tools/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Refine request failed' }));
        // 401 first — it is not a 402, and each check then reads only its own status. The
        // refusal's flag carries the cause to this turn's copy (lib/net/run-failure.ts).
        if (reportSession401(res.status)) throw new SessionExpiredRefusal();
        if (reportCredit402(res.status, err)) {
          // The wall dialog is up (CreditWallListener) and it IS the UI: unwind without drawing an
          // inline error under it (see CreditWallRefusal — the old throw put a futile retry there).
          throw new CreditWallRefusal(err.message);
        }
        throw new Error((err as { error?: string }).error ?? 'Refine request failed');
      }
      if (!res.body) throw new Error('No response body');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!feed.wanted()) continue; // let go, kept by no left run: read on to the end, draw nothing
        buffer += decoder.decode(value, { stream: true });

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
            continue;
          }

          // The run's steps (spec 2026-12-07 §3): drawn while live; a run let go keeps writing them to its
          // left run (`left-runs`) and draws nothing else.
          if (eventType === 'run-step') {
            feed.frame(data);
            continue;
          }
          if (!isLive()) continue;

          if (eventType === 'evidence') {
            // Real artifacts, mid-run. parseRunEvidence is total (null on anything malformed)
            // because a throw inside this read loop would kill the whole stream — cards, receipt
            // and closing line with it — over a decorative thumbnail rail.
            const parsedEvidence = parseRunEvidence(data);
            if (parsedEvidence && isLive()) setEvidence(parsedEvidence);

          } else if (eventType === 'stage') {
            const stageName = typeof data.name === 'string' ? data.name : '';
            const stageStatus = (data.status === 'active' || data.status === 'done')
              ? data.status as StageState['status']
              : 'pending';
            if (stageName) {
              const existing = stagesRef.current.find((s) => s.name === stageName);
              let updated: StageState[];
              if (existing) {
                updated = stagesRef.current.map((s) =>
                  s.name === stageName ? { ...s, status: stageStatus } : s,
                );
              } else {
                updated = [...stagesRef.current, { name: stageName, status: stageStatus }];
              }
              stagesRef.current = updated;
              if (isLive()) setStages([...updated]);
            }
          } else if (eventType === 'followup') {
            const text = typeof data.text === 'string' ? data.text : null;
            if (text && isLive()) setFollowupText(text);
          } else if (eventType === 'content') {
            const rawBlocks = Array.isArray(data.blocks) ? data.blocks : [];
            const cards: PartialIdeaCard[] = rawBlocks
              .map((b: unknown) => {
                const block = b as Record<string, unknown>;
                const props = (block.props ?? {}) as Record<string, unknown>;
                return {
                  title: String(props.title ?? ''),
                  angle: String(props.angle ?? ''),
                  whyItFits: String(props.whyItFits ?? ''),
                  mechanism: String(props.mechanism ?? ''),
                  seedHook: String(props.seedHook ?? ''),
                  needsTake: typeof props.needsTake === 'boolean' ? props.needsTake : false,
                  topic: String(props.topic ?? ''),
                  take: String(props.take ?? ''),
                  format: props.format === null ? null : (props.format ? String(props.format) : null),
                  scrollQuote: String(props.scrollQuote ?? ''),
                  model: 'sim1-flash' as const,
                  scored: false,
                  personas: Array.isArray(props.personas)
                    ? (props.personas as ReactionPersona[])
                    : undefined,
                  proof: parseProofProp(props.proof), // §11f: receipt arrives with the face
                  grounded: parseGroundedProp(props.grounded), // run had sources, even if this card cited none
                  target: parseTargetProp(props.target), // who this idea was written for + how they reacted
                  population: parsePopulationProp(props.population), // Sim v2: N-individual projection → Population·1,000 Sheet
                  // new call system: "projected" rides the face → honest "would react", not measured.
                  provenance: parseProvenanceProp(props.provenance),
                };
              })
              .filter((c: PartialIdeaCard) => c.title.length > 0);
            cardsRef.current = cards;
            if (isLive()) setStreamingCards([...cards]);
          } else if (eventType === 'score') {
            const scoreSeedHook = typeof data.seedHook === 'string' ? data.seedHook : '';
            const band = (['Strong', 'Mixed', 'Weak'] as const).find((b) => b === data.band) ?? 'Mixed';
            const fraction = typeof data.fraction === 'string' ? data.fraction : '';
            const hadMatch = cardsRef.current.some((c) => c.seedHook === scoreSeedHook);
            let patched: PartialIdeaCard[];
            if (hadMatch) {
              patched = cardsRef.current.map((c) =>
                c.seedHook === scoreSeedHook && !c.scored
                  ? { ...c, band, fraction, scored: true }
                  : c,
              );
            } else {
              let applied = false;
              patched = cardsRef.current.map((c) => {
                if (!c.scored && !applied) { applied = true; return { ...c, band, fraction, scored: true }; }
                return c;
              });
            }
            cardsRef.current = patched;
            if (isLive()) setStreamingCards([...patched]);
          } else if (eventType === 'done') {
            // S2: unblock the UI on `done` rather than on stream-close. The server now
            // emits `done` BEFORE the follow-up chat turn, then keeps the SSE open to
            // stream the followup. Flipping isStreaming here clears the progress checklist
            // + re-enables the composer immediately; the read loop below keeps consuming
            // until the server closes the stream, so the followup event still lands and
            // renders inline (gated on followupText && !isStreaming).
            if (isLive()) {
              setIsDone(true);
              setStatusMessage(null);
    setWarnings([]);
              setIsStreaming(false);
            }
          } else if (eventType === 'error') {
            const msg = typeof data.message === 'string' ? data.message : 'Refine error';
            throw new Error(msg);
          }
        }
      }
    } catch (err) {
      // The credit wall is already up and owns this refusal — an inline error under the modal
      // would offer a retry that gets the same 402 (see CreditWallRefusal). `finally` still resets.
      if (isCreditWallRefusal(err)) return;
      const message = resolveRunError(err, 'Refine stream error');
      if (message === null) return;
      if (isLive()) setError(message);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      letGo.finish(gen);
      if (isLive()) {
        setIsStreaming(false);
        setIsClosed(true);
      }
    }
  }, [letGo]);

  const retry = useCallback(async () => {
    const last = lastCallRef.current;
    if (!last) return;
    if (last.kind === 'refine') await startRefine(last.body);
    else await start(...last.args);
  }, [start, startRefine]);

  /**
   * Convert partial streaming cards to full IdeaCardBlock shapes.
   * Cards with no band yet use "Mixed" + "–" as interim placeholders.
   */
  const toBlocks = useCallback((): IdeaCardBlock[] => {
    return streamingCards.map((c): IdeaCardBlock => ({
      type: 'idea-card',
      props: {
        title: c.title,
        angle: c.angle,
        whyItFits: c.whyItFits,
        mechanism: c.mechanism,
        seedHook: c.seedHook,
        needsTake: c.needsTake,
        topic: c.topic,
        take: c.take,
        format: c.format,
        band: c.band ?? 'Mixed',
        fraction: c.fraction ?? '–',
        scored: c.scored ?? false, // A4: drives ProofUnit's pending→scored treatment
        scrollQuote: c.scrollQuote,
        model: 'sim1-flash',
        personas: c.personas, // S3′: real per-persona reactions → named ambient Room cast (Task B)
        ...(c.proof ? { proof: c.proof } : {}), // §11f: receipt renders live, not just after reload
        // The note renders live too. This object is hand-built field-by-field, so a prop that is
        // parsed off the wire but not copied HERE is silently dropped on the streaming path —
        // and the streaming path is the only one where the half-attributed grid is ever seen.
        ...(c.grounded ? { grounded: true } : {}),
        // Same trap, same line: the target must be copied here or it renders only after a reload.
        ...(c.target ? { target: c.target } : {}),
        // Sim v2 Stage 2 — the population projection renders live in the Sheet, not just after reload.
        ...(c.population ? { population: c.population } : {}),
        // Provenance (new call system) — a "projected" card must read "would react / projected" LIVE,
        // not only after a reload; omitted ⇒ the renderer's MEASURED default (legacy back-compat).
        ...(c.provenance ? { provenance: c.provenance } : {}),
      },
    }));
  }, [streamingCards]);

  return {
    streamingCards,
    statusMessage,
    warnings,
    isStreaming,
    error,
    isDone,
    isStopped,
    runs,
    isClosed,
    stages,
    steps,
    evidence,
    followupText,
    outliersAvailable,
    start,
    findOutliers,
    startRefine,
    retry,
    stop,
    detach,
    reset,
    toBlocks,
  };
}
