'use client';

/**
 * useScriptStream — SSE consumer for POST /api/tools/script (Plan 06-05).
 *
 * Clones use-hooks-stream.ts structure with script-card semantics (ONE card per run).
 *
 * CRITICAL: uses fetch + res.body.getReader() (NOT EventSource).
 * EventSource is GET-only and cannot POST a body (BLOCKER-1 from 03-04).
 *
 * SSE event contract (mirrors hooks + script routes):
 *   event: stage    { name: string, status: "active"|"done" } — real pipeline stages
 *   event: content  { blocks: ScriptCardBlock[] } — card face (beats+openingBeatSeed+scrollQuote)
 *   event: score    { band, fraction, model } — opener band chip (content-first)
 *   event: followup { text: string } — model-authored follow-up turn
 *   event: done     { count: N }
 *   event: error    { message: string }
 *
 * Content-first pattern (D-02):
 *   1. content event → render card face (beats + openingBeatSeed + scrollQuote)
 *      with placeholder band ("Mixed") until the score event arrives.
 *   2. score event → patch band + fraction on the card.
 *
 * start(ask, platform, anchor?) POSTs to /api/tools/script.
 *   ask — topic or empty; anchor — carries hookLine from hooks→script chain handoff.
 */

import { useCallback, useRef, useState } from 'react';
import { reportCredit402, CreditWallRefusal, isCreditWallRefusal } from '@/lib/billing/credit-wall';
import { reportSession401, SessionExpiredRefusal } from '@/lib/auth/session-expired';
import { resolveRunError } from '@/lib/net/run-failure';
import type { HookProof, ScriptCardBlock, PopulationAggregateBlock, ReactionPersona } from '@/lib/tools/blocks';
import { parseProofProp, parseGroundedProp, parsePopulationProp } from '@/lib/tools/blocks';
import type { StageState } from '@/components/thread/progress-checklist';
import { parseRunEvidence, type RunEvidence } from '@/lib/tools/evidence';
import type { IntentLens } from '@/lib/audience/intent-lens';
import { useLetGoRun, type StreamHookOptions } from '@/hooks/queries/use-let-go-run';
import type { RunStep } from '@/lib/tools/run-steps';

/**
 * Parse a raw `production` prop off the SSE face into a validated shoot-plan, or undefined. Mirrors
 * the runner's coercion: shots+onScreenText+setup are required together (a partial block is dropped
 * whole, never rendered half-formed); edit is optional. Keeps the live stream honest — no fabricated
 * shoot plan appears from a malformed payload.
 */
function parseProductionProp(raw: unknown): ScriptCardBlock['props']['production'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;
  const str = (v: unknown): string | undefined =>
    typeof v === 'string' && v.trim().length > 0 ? v : undefined;
  const shots = str(p.shots);
  const onScreenText = str(p.onScreenText);
  const setup = str(p.setup);
  if (!shots || !onScreenText || !setup) return undefined;
  const edit = str(p.edit);
  return { shots, onScreenText, setup, ...(edit ? { edit } : {}) };
}

/**
 * Parse the `provenance` prop off the SSE face. Only the two known literals survive; anything else
 * (absent, malformed) → undefined ⇒ the card renders as a legacy MEASURED one (back-compat). Without
 * this the projected card's live face would claim a measurement it never ran (new call system).
 */
function parseProvenanceProp(raw: unknown): 'projected' | 'measured' | undefined {
  return raw === 'projected' || raw === 'measured' ? raw : undefined;
}

// ── Partial script card (band/fraction absent until score event) ───────────────

export interface PartialScriptCard {
  beats: ScriptCardBlock['props']['beats'];
  openingBeatSeed: string;
  scrollQuote: string;
  model: 'sim1-flash';
  band?: 'Strong' | 'Mixed' | 'Weak';
  fraction?: string;
  scored: boolean;
  // S3′: opener's real per-persona reactions → named ambient Room cast live, pre-reload (Task B).
  personas?: ReactionPersona[];
  // §11f: the grounded receipt, streamed WITH the face. undefined on ungrounded/unattributed
  // cards (mirrors use-hooks-stream — the stream path must never drop proof).
  proof?: HookProof;
  // Did the RUN have sources, even if this card cited none? Drives the card's <NoSourceNote>.
  // Declared, not merely passed: the live stream is the ONLY path on which the half-attributed
  // grid is visible, so a type that omitted it would let the boundary drop it.
  grounded?: boolean;
  // AUDIENCE SIM v2 (Stage 2): the opener's N-individual population projection → Population·1,000
  // Sheet. undefined on General/uncalibrated/uncharacterized runs. Same reload-only hazard as
  // proof: declared + parsed + carried through toBlocks so it renders live, not only after reload.
  population?: PopulationAggregateBlock;
  // READY TO FILM (owner 2026-07-22): topic·format meta line + the "How to film" production block.
  // Same reload-only hazard as proof — declared + carried through toBlocks so they render live.
  topic?: string;
  format?: string;
  production?: ScriptCardBlock['props']['production'];
  // PROVENANCE (new Qwen call system, 2026-07-22): "projected" ⇒ the opener band/fraction is the
  // writer's generation-time estimate (no opener SIM ran), so the card reads in the conditional
  // ("would stop"). Absent ⇒ MEASURED (legacy). Same reload-only hazard as proof — declared + parsed
  // + carried through toBlocks, or the LIVE card claims a measurement it never ran.
  provenance?: 'projected' | 'measured';
}

export interface UseScriptStreamReturn {
  /** Cards streamed in-flight (partial until scored). One card per run (D-02). */
  streamingCards: PartialScriptCard[];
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
  /** Pipeline stages — populated by SSE stage events (STUDIO-01). */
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
  /** Model-authored follow-up text from the followup SSE event. */
  followupText: string | null;
  /**
   * True when the server signalled (via the `outliers` SSE event) that a live scrape could find
   * proven outliers this run couldn't. Drives the "Find new outliers" affordance. Cleared at the
   * start of every run; false on a clean grounded run or a platform that can't be scraped.
   */
  outliersAvailable: boolean;
  /** Run-level degrade notices from the `warning` SSE event ([] on a clean run). */
  warnings: string[];
  /**
   * Start the Script stream.
   * ask: topic/topic-seed or empty; anchor: hookLine from hooks→script handoff (optional).
   *
   * opts.allowScrape authorizes a live outlier scrape for THIS run (explicit spend) — set only by
   * findOutliers(), never by a normal send.
   */
  start: (ask: string, platform: string, anchor?: string, intent?: IntentLens, opts?: { allowScrape?: boolean }) => Promise<void>;
  /**
   * Re-run the LAST script send with a live outlier scrape authorized (allowScrape: true) — the
   * "Find new outliers" action. Scrapes fresh proven outliers on the same subject and write-throughs
   * them into the cache (so the next normal run is grounded free). No-op before the first run.
   */
  findOutliers: () => Promise<void>;
  /**
   * Replay the last call exactly as it was made (the failed turn's Retry): its ask, platform, anchor
   * hook and intent, "Find new outliers" with its scrape. No-op before the first call.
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
   * Convert streaming cards to full ScriptCardBlock shapes for rendering.
   * Cards with no score yet use "Mixed" + "–" as interim placeholders.
   */
  toBlocks: () => ScriptCardBlock[];
}

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useScriptStream(streamOpts: StreamHookOptions = {}): UseScriptStreamReturn {
  const [streamingCards, setStreamingCards] = useState<PartialScriptCard[]>([]);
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
  const [warnings, setWarnings] = useState<string[]>([]);

  // The in-flight request's controller; null once its stream has ended, so Stop can tell a run it
  // cut short from one that was already over.
  const abortRef = useRef<AbortController | null>(null);
  // The last call as it was made, so Retry replays the run the creator asked for.
  const lastCallRef = useRef<Parameters<UseScriptStreamReturn['start']> | null>(null);
  const isMountedRef = useRef(true);
  // The last normal send's args, so findOutliers() can replay the SAME subject with a scrape
  // authorized. The scrape query is derived from ask/anchor, so replaying "" would scrape on the
  // niche only — we must re-send the real ask/platform/anchor/intent.
  const lastRunRef = useRef<{ ask: string; platform: string; anchor?: string; intent?: IntentLens } | null>(null);

  // The let-go machinery (`use-let-go-run`): each request's number and liveness, a thread switch or an
  // unmount letting the run go on in the background, and the mount effect that owns `isMountedRef`.
  const letGo = useLetGoRun(abortRef, isMountedRef, { setSteps, onLeave: streamOpts.onLeave });

  const cardsRef = useRef<PartialScriptCard[]>([]);
  const stagesRef = useRef<StageState[]>([]);

  const reset = useCallback(() => {
    setStreamingCards([]);
    setIsStreaming(false);
    setError(null);
    setIsDone(false);
    setIsStopped(false);
    setIsClosed(false);
    setStages([]);
    setSteps([]);
    setEvidence(null);
    setWarnings([]);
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
    anchor?: string,
    intent?: IntentLens,
    opts?: { allowScrape?: boolean },
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // This request's number and liveness (`use-let-go-run`): once let go, it keeps writing its `run-step`
    // frames into its left run and every other frame it still sends is dropped, so it reaches its end
    // without touching the next chat's run.
    const { gen, isLive, steps: feed } = letGo.begin();
    lastCallRef.current = [ask, platform, anchor, intent, opts];

    // Remember this send so findOutliers() can replay the SAME subject with a scrape authorized.
    // The allowScrape flag itself is NOT stored — each findOutliers() sets it explicitly.
    lastRunRef.current = { ask, platform, anchor, intent };

    setStreamingCards([]);
    setError(null);
    setIsDone(false);
    setIsClosed(false);
    setIsStopped(false);
    setIsStreaming(true);
    setRuns((r) => r + 1);
    setStages([]);
    setEvidence(null);
    setWarnings([]);
    setFollowupText(null);
    setOutliersAvailable(false);
    cardsRef.current = [];
    stagesRef.current = [];

    try {
      // allowScrape rides the body ONLY when explicitly authorized (findOutliers) — a normal send
      // omits it, so the route's `body.allowScrape === true` check keeps the scrape off by default.
      const body: Record<string, unknown> = { ask, platform };
      if (anchor) body.anchor = anchor;
      if (intent) body.intent = intent;
      if (opts?.allowScrape) body.allowScrape = true;

      const res = await fetch('/api/tools/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Script request failed' }));
        // 401 first — it is not a 402, and each check then reads only its own status. The
        // refusal's flag carries the cause to this turn's copy (lib/net/run-failure.ts).
        if (reportSession401(res.status)) throw new SessionExpiredRefusal();
        if (reportCredit402(res.status, err)) {
          // The wall dialog is up (CreditWallListener) and it IS the UI: unwind without drawing an
          // inline error under it (see CreditWallRefusal — the old throw put a futile retry there).
          throw new CreditWallRefusal(err.message);
        }
        throw new Error((err as { error?: string }).error ?? 'Script request failed');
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

          } else if (eventType === 'warning') {
            // Run-level degrade notices (mirrors use-hooks-stream). The route has emitted these
            // since grounding shipped; this branch is what reads them at the glass.
            const list = Array.isArray(data.warnings)
              ? data.warnings.filter((w: unknown): w is string => typeof w === 'string')
              : [];
            if (list.length > 0 && isLive()) setWarnings(list);

          } else if (eventType === 'followup') {
            const text = typeof data.text === 'string' ? data.text : null;
            if (text && isLive()) setFollowupText(text);

          } else if (eventType === 'outliers') {
            // The server says a live scrape could find proven outliers this run couldn't. Flip the
            // flag that drives the "Find new outliers" affordance. Only ever true here — the server
            // is the sole authority on whether a scrape would actually do anything.
            if (data.available === true && isLive()) setOutliersAvailable(true);

          } else if (eventType === 'content') {
            // content event: card face with beats+openingBeatSeed+scrollQuote; band/fraction absent
            const rawBlocks = Array.isArray(data.blocks) ? data.blocks : [];
            const cards: PartialScriptCard[] = rawBlocks
              .map((b: unknown) => {
                const block = b as Record<string, unknown>;
                const props = (block.props ?? {}) as Record<string, unknown>;
                const beats = Array.isArray(props.beats)
                  ? (props.beats as Array<{ label?: unknown; content?: unknown; timing?: unknown; retentionMarker?: unknown; filming?: unknown }>).map((beat) => ({
                      label: String(beat.label ?? ''),
                      content: String(beat.content ?? ''),
                      timing: String(beat.timing ?? ''),
                      retentionMarker: String(beat.retentionMarker ?? ''),
                      // Per-beat filming cue (owner 2026-07-22) — carried live; omitted when absent
                      // so a beat with no director cue stays cue-less (honest-absent), not "".
                      ...(typeof beat.filming === 'string' && beat.filming.trim().length > 0
                        ? { filming: beat.filming }
                        : {}),
                    }))
                  : [];
                const production = parseProductionProp(props.production);
                return {
                  beats,
                  openingBeatSeed: String(props.openingBeatSeed ?? ''),
                  scrollQuote: String(props.scrollQuote ?? ''),
                  model: 'sim1-flash' as const,
                  scored: false,
                  personas: Array.isArray(props.personas)
                    ? (props.personas as ReactionPersona[])
                    : undefined,
                  proof: parseProofProp(props.proof), // §11f: receipt arrives with the face
                  grounded: parseGroundedProp(props.grounded), // run had sources, even if this card cited none
                  population: parsePopulationProp(props.population), // Sim v2: opener projection → Population·1,000 Sheet
                  // new call system: "projected" rides the face → honest "would stop", not measured.
                  ...(parseProvenanceProp(props.provenance)
                    ? { provenance: parseProvenanceProp(props.provenance) }
                    : {}),
                  // Ready-to-film card-level fields (owner 2026-07-22) — carried live off the face,
                  // else they'd render only after a reload from the persisted block. Omitted when absent.
                  ...(typeof props.topic === 'string' && props.topic.trim() ? { topic: props.topic } : {}),
                  ...(typeof props.format === 'string' && props.format.trim() ? { format: props.format } : {}),
                  ...(production ? { production } : {}),
                };
              })
              .filter((c: PartialScriptCard) => c.beats.length > 0);

            cardsRef.current = cards;
            if (isLive()) setStreamingCards([...cards]);

          } else if (eventType === 'score') {
            // score event: patch the card (only one card per run — D-02)
            const band = (['Strong', 'Mixed', 'Weak'] as const).find((b) => b === data.band) ?? 'Mixed';
            const fraction = typeof data.fraction === 'string' ? data.fraction : '';

            const patched = cardsRef.current.map((c) =>
              !c.scored ? { ...c, band, fraction, scored: true } : c,
            );
            cardsRef.current = patched;
            if (isLive()) setStreamingCards([...patched]);

          } else if (eventType === 'done') {
            // S2: unblock the UI on `done` rather than on stream-close. The server emits
            // `done` BEFORE the follow-up chat turn, then keeps the SSE open to stream the
            // followup. Flipping isStreaming here clears the progress checklist + re-enables
            // the composer immediately; the read loop keeps consuming until the server
            // closes the stream, so the followup event still lands and renders inline.
            if (isLive()) {
              setIsDone(true);
              setIsStreaming(false);
            }

          } else if (eventType === 'error') {
            const msg = typeof data.message === 'string' ? data.message : 'Script error';
            throw new Error(msg);
          }
        }
      }
    } catch (err) {
      // The credit wall is already up and owns this refusal — an inline error under the modal
      // would offer a retry that gets the same 402 (see CreditWallRefusal). `finally` still resets.
      if (isCreditWallRefusal(err)) return;
      // A null result means draw nothing: an abort is the user's own Stop, not a failure.
      const message = resolveRunError(err, 'Script stream error');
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

  const findOutliers = useCallback(async () => {
    const last = lastRunRef.current;
    if (!last) return;
    await start(last.ask, last.platform, last.anchor, last.intent, { allowScrape: true });
  }, [start]);

  const retry = useCallback(async () => {
    const last = lastCallRef.current;
    if (last) await start(...last);
  }, [start]);

  const toBlocks = useCallback((): ScriptCardBlock[] => {
    return streamingCards.map((c): ScriptCardBlock => ({
      type: 'script-card',
      props: {
        beats: c.beats,
        openingBeatSeed: c.openingBeatSeed,
        band: c.band ?? 'Mixed',
        fraction: c.fraction ?? '–',
        scrollQuote: c.scrollQuote,
        model: 'sim1-flash',
        personas: c.personas, // S3′: real per-persona reactions → named ambient Room cast (Task B)
        ...(c.proof ? { proof: c.proof } : {}), // §11f: receipt renders live, not just after reload
        // The note renders live too. This object is hand-built field-by-field, so a prop parsed
        // off the wire but not copied HERE is silently dropped on the streaming path — the only
        // path where a half-attributed run is ever seen.
        ...(c.grounded ? { grounded: true } : {}),
        // Sim v2 Stage 2 — the opener projection renders live in the Sheet, not just after reload.
        ...(c.population ? { population: c.population } : {}),
        // Provenance (new call system) — a "projected" card must read "would stop / projected" LIVE,
        // not only after a reload; omitted ⇒ the renderer's MEASURED default (legacy back-compat).
        ...(c.provenance ? { provenance: c.provenance } : {}),
        // Ready-to-film (owner 2026-07-22) — carried onto the live block so the topic·format meta +
        // "How to film" block render in-flight, not only after a reload. Omitted when absent.
        ...(c.topic ? { topic: c.topic } : {}),
        ...(c.format ? { format: c.format } : {}),
        ...(c.production ? { production: c.production } : {}),
      },
    }));
  }, [streamingCards]);

  return {
    streamingCards,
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
    warnings,
    start,
    findOutliers,
    retry,
    stop,
    detach,
    reset,
    toBlocks,
  };
}
