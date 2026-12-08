'use client';

/**
 * useRemixStream — SSE consumer for POST /api/tools/remix/run (Plan 06-05).
 *
 * Clones use-hooks-stream.ts structure with remix-card semantics (ONE card per run).
 *
 * CRITICAL: uses fetch + res.body.getReader() (NOT EventSource).
 * EventSource is GET-only and cannot POST a body (BLOCKER-1 from 03-04).
 *
 * SSE event contract (mirrors remix/run route from 06-04):
 *   event: stage    { name: string, status: "active"|"done" } — Resolving/Decoding/Adapting/Simulating
 *   event: content  { blocks: RemixCardBlock[] } — card face (adaptedHook+sourceDecode+scrollQuote)
 *   event: score    { band, fraction, model } — adapted-hook band chip (content-first)
 *   event: followup { text: string } — model-authored follow-up turn
 *   event: done     { count: N }
 *   event: error    { error: "resolve_failed"|"decode_failed"|"adapt_failed", warnings } (a runner
 *                   failure) or { message: string } (the route threw)
 *
 * Content-first pattern (D-02):
 *   1. content event → render card face with placeholder band ("Mixed") until score event.
 *   2. score event → patch band + fraction on the card.
 *
 * start(url, platform) POSTs to /api/tools/remix/run.
 *   url — a trending/competitor TikTok URL to decode + adapt.
 */

import { useCallback, useRef, useState } from 'react';
import { reportCredit402, CreditWallRefusal, isCreditWallRefusal } from '@/lib/billing/credit-wall';
import { reportSession401, SessionExpiredRefusal } from '@/lib/auth/session-expired';
import { resolveRunError } from '@/lib/net/run-failure';
import { REMIX_UNSUPPORTED_LINK } from '@/lib/tools/skill-capabilities';
import type { RemixCardBlock, PopulationAggregateBlock, ReactionPersona, HookProof } from '@/lib/tools/blocks';
import { parsePopulationProp, parseProofProp } from '@/lib/tools/blocks';
import type { StageState } from '@/components/thread/progress-checklist';
import { parseRunEvidence, type RunEvidence } from '@/lib/tools/evidence';
import type { IntentLens } from '@/lib/audience/intent-lens';
import { useLetGoRun, type StreamHookOptions } from '@/hooks/queries/use-let-go-run';
import type { RunStep } from '@/lib/tools/run-steps';

// ── Partial remix card (band/fraction absent until score event) ────────────────

export interface PartialRemixCard {
  adaptedHook: string;
  angle: string;
  whoItsFor: string;
  formatBorrowed: string;
  sourceDecode: {
    hookPattern: string;
    structure: string;
    theTurn: string;
    emotionalBeat: string;
    /** The decode's plain line (WHY_PLAIN_RULE), when it wrote one. */
    whyPlain?: string;
  };
  scrollQuote: string;
  model: 'sim1-flash';
  band?: 'Strong' | 'Mixed' | 'Weak';
  fraction?: string;
  scored: boolean;
  // SOURCE ATTRIBUTION (2026-07-13): the attributed source-video receipt (handle/views/cover) — the
  // core of a remix card (it adapts ONE specific real video). undefined when the actor named no
  // author. Same reload-only hazard as proof on hooks/ideas: declared + parsed + carried through
  // toBlocks so the source renders live, not as an anonymous thumbnail until a reload.
  proof?: HookProof;
  // Back-compat source thumbnail (superseded by `proof` for display). undefined when absent.
  coverUrl?: string;
  // D-03 steer tag: the calibrated audience this remix was generated for. undefined = General (no tag).
  audienceName?: string;
  // S3′: adapted hook's real per-persona reactions → named ambient Room cast live, pre-reload (Task B).
  personas?: ReactionPersona[];
  // AUDIENCE SIM v2 (Stage 2): the adapted hook's N-individual population projection → Population·
  // 1,000 Sheet. undefined on General/uncalibrated/uncharacterized runs. Declared + parsed +
  // carried through toBlocks so it renders live, not only after a reload (the reload-only hazard).
  population?: PopulationAggregateBlock;
  // READY TO FILM (owner 2026-07-22): the shoot plan for YOUR adapted version. undefined when the
  // adapt model returned none. Same reload-only hazard — carried through toBlocks so it renders live.
  production?: RemixCardBlock['props']['production'];
  // PROVENANCE (new Qwen call system, 2026-07-22): "projected" ⇒ the adapted-hook band/fraction is
  // the adapt call's generation-time estimate (no persona SIM ran), so the card reads in the
  // conditional ("would stop") + tags "projected". Absent ⇒ MEASURED (legacy). Same reload-only
  // hazard as proof — declared + parsed + carried through toBlocks, or the LIVE card lies.
  provenance?: 'projected' | 'measured';
}

/**
 * Parse a raw `production` prop off the SSE face into a validated shoot-plan, or undefined. Mirrors
 * the runner's coercion: shots+onScreenText+setup are required together (partial → dropped whole);
 * edit optional. Keeps the live remix card honest — no fabricated shoot plan from a malformed payload.
 */
function parseProductionProp(raw: unknown): RemixCardBlock['props']['production'] {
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

export interface UseRemixStreamReturn {
  /** Cards streamed in-flight (partial until scored). One card per run (D-02). */
  streamingCards: PartialRemixCard[];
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
   * Start the Remix stream.
   * url: a trending/competitor TikTok URL to decode + adapt.
   * brief: what the creator wants to make from it (Discover's Remix sheet); sent only when it has words,
   * never empty (the route reads a present brief as the adaptation target).
   */
  start: (url: string, platform: string, intent?: IntentLens, brief?: string) => Promise<void>;
  /**
   * Replay the last start() exactly as it was made (the failed turn's Retry): its link, platform,
   * intent and brief. No-op before the first start.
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
   * Convert streaming cards to full RemixCardBlock shapes for rendering.
   * Cards with no score yet use "Mixed" + "–" as interim placeholders.
   */
  toBlocks: () => RemixCardBlock[];
}

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useRemixStream(streamOpts: StreamHookOptions = {}): UseRemixStreamReturn {
  const [streamingCards, setStreamingCards] = useState<PartialRemixCard[]>([]);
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

  // The in-flight request's controller; null once its stream has ended, so Stop can tell a run it
  // cut short from one that was already over.
  const abortRef = useRef<AbortController | null>(null);
  // The last call as it was made, so Retry replays the run the creator asked for.
  const lastCallRef = useRef<Parameters<UseRemixStreamReturn['start']> | null>(null);
  const isMountedRef = useRef(true);

  // The let-go machinery (`use-let-go-run`): each request's number and liveness, a thread switch or an
  // unmount letting the run go on in the background, and the mount effect that owns `isMountedRef`.
  const letGo = useLetGoRun(abortRef, isMountedRef, { setSteps, onLeave: streamOpts.onLeave });

  const cardsRef = useRef<PartialRemixCard[]>([]);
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
    setFollowupText(null);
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

  const start = useCallback(async (url: string, platform: string, intent?: IntentLens, brief?: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    // This request's number and liveness (`use-let-go-run`): once let go, it keeps writing its `run-step`
    // frames into its left run and every other frame it still sends is dropped, so it reaches its end
    // without touching the next chat's run.
    const { gen, isLive, steps: feed } = letGo.begin();
    lastCallRef.current = [url, platform, intent, brief];

    setStreamingCards([]);
    setError(null);
    setIsDone(false);
    setIsClosed(false);
    setIsStopped(false);
    setIsStreaming(true);
    setRuns((r) => r + 1);
    setStages([]);
    setEvidence(null);
    setFollowupText(null);
    cardsRef.current = [];
    stagesRef.current = [];

    try {
      const res = await fetch('/api/tools/remix/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, platform, ...(intent ? { intent } : {}), ...(brief?.trim() ? { brief: brief.trim() } : {}) }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Remix request failed' }));
        // 401 first — it is not a 402, and each check then reads only its own status. The
        // refusal's flag carries the cause to this turn's copy (lib/net/run-failure.ts).
        if (reportSession401(res.status)) throw new SessionExpiredRefusal();
        if (reportCredit402(res.status, err)) {
          // The wall dialog is up (CreditWallListener) and it IS the UI: unwind without drawing an
          // inline error under it (see CreditWallRefusal — the old throw put a futile retry there).
          throw new CreditWallRefusal(err.message);
        }
        const refusal = err as { error?: string; message?: string };
        // The route's refusal of a link that is not a TikTok or Instagram video, before anything ran:
        // named, so the turn reads that sentence and not "the generation dropped out" (run-failure.ts,
        // `unsupportedLink`).
        if (refusal.error === REMIX_UNSUPPORTED_LINK.error) {
          throw Object.assign(new Error(refusal.message ?? REMIX_UNSUPPORTED_LINK.message), { unsupportedLink: true });
        }
        // A refusal's `message` is its sentence for the creator; `error` is its code.
        throw new Error(refusal.message ?? refusal.error ?? 'Remix request failed');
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
            // content event: card face; band/fraction absent until score event
            const rawBlocks = Array.isArray(data.blocks) ? data.blocks : [];
            const cards: PartialRemixCard[] = rawBlocks
              .map((b: unknown) => {
                const block = b as Record<string, unknown>;
                const props = (block.props ?? {}) as Record<string, unknown>;
                const sourceDecode = (props.sourceDecode ?? {}) as Record<string, unknown>;
                return {
                  adaptedHook: String(props.adaptedHook ?? ''),
                  angle: String(props.angle ?? ''),
                  whoItsFor: String(props.whoItsFor ?? ''),
                  formatBorrowed: String(props.formatBorrowed ?? ''),
                  sourceDecode: {
                    hookPattern: String(sourceDecode.hookPattern ?? ''),
                    structure: String(sourceDecode.structure ?? ''),
                    theTurn: String(sourceDecode.theTurn ?? ''),
                    emotionalBeat: String(sourceDecode.emotionalBeat ?? ''),
                    // The plain line, when the decode wrote one: rebuilt with the four above, it was
                    // dropped here and shown only after a reload.
                    ...(typeof sourceDecode.whyPlain === 'string' ? { whyPlain: sourceDecode.whyPlain } : {}),
                  },
                  scrollQuote: String(props.scrollQuote ?? ''),
                  model: 'sim1-flash' as const,
                  scored: false,
                  proof: parseProofProp(props.proof), // source attribution rides the face (else reload-only)
                  coverUrl: typeof props.coverUrl === 'string' && props.coverUrl.length > 0 ? props.coverUrl : undefined,
                  audienceName: typeof props.audienceName === 'string' && props.audienceName.length > 0 ? props.audienceName : undefined,
                  personas: Array.isArray(props.personas)
                    ? (props.personas as ReactionPersona[])
                    : undefined,
                  population: parsePopulationProp(props.population), // Sim v2: adapted-hook projection → Population·1,000 Sheet
                  production: parseProductionProp(props.production), // owner 2026-07-22: YOUR-version shoot plan renders live, not reload-only
                  // new call system: "projected" rides the face → honest "would stop", not measured.
                  provenance: parseProvenanceProp(props.provenance),
                };
              })
              .filter((c: PartialRemixCard) => c.adaptedHook.length > 0);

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
            if (isLive()) {
              setIsDone(true);
            }

          } else if (eventType === 'error') {
            // Two shapes (remix/run/route.ts): a runner failure is `{ error: "resolve_failed" |
            // "decode_failed" | "adapt_failed", warnings }`, a throw is `{ message }`. Reading only
            // `message` turned every runner failure into "Remix error".
            const msg =
              typeof data.message === 'string' ? data.message
              : typeof data.error === 'string' ? data.error
              : 'Remix error';
            throw new Error(msg);
          }
        }
      }
    } catch (err) {
      // The credit wall is already up and owns this refusal — an inline error under the modal
      // would offer a retry that gets the same 402 (see CreditWallRefusal). `finally` still resets.
      if (isCreditWallRefusal(err)) return;
      // A null result means draw nothing: an abort is the user's own Stop, not a failure.
      const message = resolveRunError(err, 'Remix stream error');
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
    if (last) await start(...last);
  }, [start]);

  const toBlocks = useCallback((): RemixCardBlock[] => {
    return streamingCards.map((c): RemixCardBlock => ({
      type: 'remix-card',
      props: {
        adaptedHook: c.adaptedHook,
        angle: c.angle,
        whoItsFor: c.whoItsFor,
        formatBorrowed: c.formatBorrowed,
        sourceDecode: c.sourceDecode,
        band: c.band ?? 'Mixed',
        fraction: c.fraction ?? '–',
        scrollQuote: c.scrollQuote,
        model: 'sim1-flash',
        personas: c.personas, // S3′: real per-persona reactions → named ambient Room cast (Task B)
        // Source attribution — the receipt renders live (was dropped → source was an anonymous
        // thumbnail until a reload). This object is hand-built field-by-field, so a prop parsed off
        // the wire but not copied HERE is silently dropped on the streaming path — the only path a
        // user actually watches. Same trap the proof/target/population lines fix on the other cards.
        ...(c.proof ? { proof: c.proof } : {}),
        ...(c.coverUrl ? { coverUrl: c.coverUrl } : {}),
        ...(c.audienceName ? { audienceName: c.audienceName } : {}),
        // Sim v2 Stage 2 — the adapted-hook projection renders live in the Sheet, not just after reload.
        ...(c.population ? { population: c.population } : {}),
        // Ready-to-film (owner 2026-07-22) — the YOUR-version shoot plan renders live, not reload-only.
        ...(c.production ? { production: c.production } : {}),
        // Provenance (new call system) — a "projected" card must read "would stop / projected" LIVE,
        // not only after a reload; omitted ⇒ the renderer's MEASURED default (legacy back-compat).
        ...(c.provenance ? { provenance: c.provenance } : {}),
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
    start,
    retry,
    stop,
    detach,
    reset,
    toBlocks,
  };
}
