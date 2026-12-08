"use client";

/**
 * TextSimProvider — the ONE place in the thread that runs text simulations (spec §4.1, plan Task 4).
 *
 * A card's gauge fires `POST /api/tools/react` (1 credit) with the legacy body
 * (`reactRequestBody`, `src/components/app/home/v8/fire-sim.ts`): hook and idea get their framing,
 * script and remix the route's default, exactly as the legacy door sends it.
 *
 * - ONE request in flight in the whole provider; the rest wait in a FIFO queue. Parallel `react`
 *   calls lose seals on the server (each run merges into the thread row it read 7-11 s earlier), and
 *   the credit gate holds no reservation, so a queue is also the honest way to spend.
 * - Keys are `sealKey(text)` (trimmed), so duplicate texts share one state and one request.
 * - A result is handed to the composer through `onSealed`; the composer merges it into its seal map
 *   and passes the map back as `seals`. The number a gauge shows is read from that map only
 *   (`stopNumberOf`: `Math.round(population.stopPct)`), the same as for a seal that came with the
 *   thread. Both updates land in one commit, so a row goes from running straight to its number.
 * - The state lives here, above the thread, so a turn's remount on the live → persisted swap keeps a
 *   running row running and a "2 of 3" counting.
 *
 * Outcomes: 200 with a number → sealed. 200 without a usable population → this text failed AND the
 * rest of the queue dropped: the route returns `population: null` deterministically for an audience
 * with no population signature (a preset) and still bills, so every later run would also be paid
 * for and show no number. 402 → the credit wall, this text failed, the rest of the queue dropped (do
 * not keep spending into a wall). Any other status or a network error → failed, the queue goes on.
 * A 401 also announces the ended session, as the legacy fire does. A request still open after
 * `TEXT_TEST_TIMEOUT_MS` is a stall: it is aborted and fails as a network error does ("Couldn't
 * test", the queue goes on), so it cannot hold every text-result link that waits on `busy`.
 *
 * The request asks for the route's stream (spec 2026-12-07 §5): the run's phases land as steps
 * (`stepsOf`, the running text only), and its `done` frame carries the same 200 body the JSON does. An
 * `error` frame, or a stream that ends before `done`, is a failure. A JSON answer still reads as before.
 */

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { reactRequestBody, fractionToStopPct } from "@/components/app/home/v8/fire-sim";
import { reportCredit402 } from "@/lib/billing/credit-wall";
import { reportSession401 } from "@/lib/auth/session-expired";
import { sealKey, type SimSeal } from "@/lib/threads/sim-seals";
import type { WireSimSealMap } from "@/lib/onboarding/verdict-seal";
import { stopNumberOf } from "@/lib/thread-next/stop-number";
import { applyStepFrame, type RunStep } from "@/lib/tools/run-steps";
import { textResultOf, type TextResultModel } from "@/lib/result/text-result";
import type { GaugeState } from "./answer-gauge";

/** The legacy descriptor kinds (`ambient-descriptors.ts` `KIND_BY_BLOCK_TYPE`). */
export type TextKind = "hook" | "idea" | "script" | "remix";

export interface TextSimApi {
  /** done (a number in the seal map) > running (the one in flight) > waiting (queued) > empty. */
  stateOf(text: string): GaugeState;
  /** Its last simulation failed and it has no number; cleared when it is fired again. */
  failed(text: string): boolean;
  /** Enqueue one. No-op when it is done, queued or running, or empty. For events (a tap): the
   *  queue starts once the provider has mounted. */
  fire(text: string, kind: TextKind): void;
  /** Enqueue the not-done ones, in order, as one batch. */
  fireAll(items: { text: string; kind: TextKind }[]): void;
  /**
   * Non-null while a batch that holds one of `texts` is queued or running, including a single
   * `fire` (total 1). `total` = the items those `fire`/`fireAll` calls enqueued; `done` = how many
   * of them finished (sealed or failed). Batches for these texts that overlap in time are summed, so
   * two single taps read "1 of 2", then "2 of 2".
   */
  progress(texts: readonly string[]): { done: number; total: number } | null;
  /**
   * The steps of the run in flight for `text` (spec 2026-12-07 §5): `[]` until its first step lands,
   * null for a text that is not running. For the detail sheet's gauge (its status words).
   */
  stepsOf(text: string): readonly RunStep[] | null;
  /**
   * The per-group result of a text with a number (spec 2026-12-07 §2.2): `textResultOf` of its seal's
   * population, the result page's own model, so the detail sheet and the page cannot read one result two
   * ways. Null without a number (no seal, none usable, a sealed wire seal).
   */
  resultOf(text: string): TextResultModel | null;
  /**
   * True while any text in this provider is queued or running. Leaving the thread unmounts the provider,
   * which aborts the run in flight and drops every queued test, so every text-result link in the thread
   * waits on it (owner 2026-12-08: not only a pack's own batch, any test). A video card's own primaries do
   * not (owner D1, 2026-12-08: a video's page is not a text test).
   */
  busy: boolean;
}

// ─── The queue (pure) ────────────────────────────────────────────────────────

interface Item {
  key: string;
  kind: TextKind;
  batch: number;
}

interface Batch {
  id: number;
  keys: readonly string[];
  total: number;
  finished: number;
  /** `tick` when it was enqueued / when its last item finished (or it was dropped). */
  openedAt: number;
  closedAt: number | null;
}

interface SimState {
  queue: readonly Item[];
  running: Item | null;
  failed: ReadonlySet<string>;
  /** Batches since the queue was last idle (pruned when it goes idle). */
  batches: readonly Batch[];
  tick: number;
  nextBatch: number;
}

const IDLE: SimState = { queue: [], running: null, failed: new Set(), batches: [], tick: 0, nextBatch: 1 };

/** `stop` = failed, and nothing more may be spent: the credit wall, or a billed run with no number. */
type Outcome = "sealed" | "failed" | "stop";

function isBusy(s: SimState, key: string): boolean {
  return s.running?.key === key || s.queue.some((i) => i.key === key);
}

function enqueued(s: SimState, items: { text: string; kind: TextKind }[], isDone: (key: string) => boolean): SimState {
  const seen = new Set<string>();
  const fresh: Item[] = [];
  for (const { text, kind } of items) {
    const key = sealKey(text);
    if (key.length === 0 || seen.has(key)) continue;
    seen.add(key);
    if (isDone(key) || isBusy(s, key)) continue;
    fresh.push({ key, kind, batch: s.nextBatch });
  }
  if (fresh.length === 0) return s;
  const tick = s.tick + 1;
  const failed = new Set(s.failed);
  for (const i of fresh) failed.delete(i.key);
  const batch: Batch = {
    id: s.nextBatch,
    keys: fresh.map((i) => i.key),
    total: fresh.length,
    finished: 0,
    openedAt: tick,
    closedAt: null,
  };
  return {
    ...s,
    queue: [...s.queue, ...fresh],
    failed,
    batches: [...s.batches, batch],
    tick,
    nextBatch: s.nextBatch + 1,
  };
}

function finished(s: SimState, item: Item, outcome: Outcome): SimState {
  const tick = s.tick + 1;
  const failed = new Set(s.failed);
  if (outcome === "sealed") failed.delete(item.key);
  else failed.add(item.key);
  let batches = s.batches.map((b) => {
    if (b.id !== item.batch) return b;
    const n = b.finished + 1;
    return { ...b, finished: n, closedAt: n >= b.total ? tick : b.closedAt };
  });
  // Stop: drop what is still waiting (back to empty, not failed); every batch ends here.
  const queue = outcome === "stop" ? [] : s.queue;
  if (outcome === "stop") batches = batches.map((b) => (b.closedAt === null ? { ...b, closedAt: tick } : b));
  // Idle: nothing can still be counting, so forget the batches.
  if (queue.length === 0) batches = [];
  return { ...s, running: null, queue, failed, batches, tick };
}

function progressOf(s: SimState, texts: readonly string[]): { done: number; total: number } | null {
  const want = new Set(texts.map(sealKey).filter((k) => k.length > 0));
  const mine = s.batches.filter((b) => b.keys.some((k) => want.has(k)));
  const newest = mine[mine.length - 1];
  // FIFO: batches close in the order they opened, so the newest one is open iff any of them is.
  if (!newest || newest.closedAt !== null) return null;
  // Walk back while each older batch was still open when the group so far began.
  let start = newest.openedAt;
  let done = newest.finished;
  let total = newest.total;
  for (let i = mine.length - 2; i >= 0; i--) {
    const b = mine[i]!;
    if (b.closedAt !== null && b.closedAt <= start) break;
    start = Math.min(start, b.openedAt);
    done += b.finished;
    total += b.total;
  }
  return { done, total };
}

// ─── The request ─────────────────────────────────────────────────────────────

/** The `react` route's 200 body: `{ fraction, scrollQuote, personas, population, slice }`. */
interface ReactOk {
  fraction?: unknown;
  scrollQuote?: unknown;
  personas?: unknown;
  population?: unknown;
}

/** The seal the route wrote, as the client can rebuild it; null when the run has no number. */
function sealOf(data: unknown): SimSeal | null {
  if (!data || typeof data !== "object") return null;
  const d = data as ReactOk;
  if (!d.population || typeof d.population !== "object") return null;
  const seal: SimSeal = {
    pct: (typeof d.fraction === "string" ? fractionToStopPct(d.fraction) : null) ?? 0,
    band: null,
    at: new Date().toISOString(),
    population: d.population as NonNullable<SimSeal["population"]>,
    ...(Array.isArray(d.personas) ? { personas: d.personas as NonNullable<SimSeal["personas"]> } : {}),
    ...(typeof d.scrollQuote === "string" ? { scrollQuote: d.scrollQuote } : {}),
  };
  return stopNumberOf(seal) === null ? null : seal;
}

/** A stream that ended without a `done` frame (an `error` frame, a cut connection, or the time limit). */
const STREAM_FAILED = Symbol("stream failed");

/**
 * How long one text test's request may stay open, from its own start (not its batch's). Past it the
 * request is a stall, not a slow run: the route's slowest healthy run is its one Flash call, capped at
 * 60 s (`run-flash-text-mode.ts`; the concurrent characterize at 30 s), plus its auth and writes. A
 * stalled request would otherwise hold every text-result link in the thread (they wait on `busy`, #691)
 * until the platform cut it. The route does not stop with the client (no cancellation), and it stores
 * the seal and bills at its end: a run cut here that still finishes on the server is billed and its
 * number shows on the next visit, while this visit says "Couldn't test". The margin above keeps that rare.
 */
export const TEXT_TEST_TIMEOUT_MS = 90_000;

/**
 * Read the react route's stream: its steps as they land (`onSteps`), then the body its `done` frame
 * carries. `done` or `error` ends the read (the reader is cancelled): a `done` result is delivered and
 * billed, so a connection that drops after it cannot turn it into a failure. An abort (`signal`: the
 * time limit, or the provider leaving) cancels the reader too, so a stream that stalls mid-run ends
 * as a failure rather than waiting on a read that never comes.
 */
async function readReaction(body: ReadableStream<Uint8Array>, onSteps: (steps: RunStep[]) => void, signal: AbortSignal): Promise<unknown> {
  const reader = body.getReader();
  const cancel = () => {
    reader.cancel().catch(() => {});
  };
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  try {
    return await readFrames(reader, onSteps);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

async function readFrames(reader: ReadableStreamDefaultReader<Uint8Array>, onSteps: (steps: RunStep[]) => void): Promise<unknown> {
  const decoder = new TextDecoder();
  let buffer = "";
  let steps: RunStep[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      let event = "message";
      let data = "";
      for (const line of frame.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7).trim();
        else if (line.startsWith("data: ")) data = line.slice(6);
      }
      if (!data) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(data);
      } catch {
        continue;
      }
      if (event === "run-step") {
        const next = applyStepFrame(steps, parsed);
        if (next !== steps) {
          steps = next;
          onSteps(steps);
        }
      } else if (event === "done" || event === "error") {
        reader.cancel().catch(() => {});
        return event === "done" ? parsed : STREAM_FAILED;
      }
    }
  }
  return STREAM_FAILED;
}

async function runOne(
  item: Item,
  signal: AbortSignal,
  onSteps: (steps: RunStep[]) => void,
): Promise<{ outcome: Outcome; seal: SimSeal | null }> {
  // The request's own controller: the provider's (`signal`, it leaving the page) or the time limit
  // aborts it. A time-limited request fails here; the provider's own abort is the caller's to read.
  const request = new AbortController();
  const abort = () => request.abort();
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  const limit = setTimeout(abort, TEXT_TEST_TIMEOUT_MS);
  try {
    const res = await fetch("/api/tools/react", {
      method: "POST",
      // The stream (spec 2026-12-07 §5): the run's phases as steps, then the same body the JSON carries.
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(reactRequestBody({ text: item.key, kind: item.kind })),
      signal: request.signal,
    });
    if (res.status === 402) {
      reportCredit402(res.status, await res.json().catch(() => null));
      return { outcome: "stop", seal: null };
    }
    if (!res.ok) {
      reportSession401(res.status);
      return { outcome: "failed", seal: null };
    }
    const stream = (res.headers?.get("content-type") ?? "").includes("text/event-stream") ? res.body : null;
    const data = stream ? await readReaction(stream, onSteps, request.signal) : await res.json().catch(() => null);
    if (data === STREAM_FAILED) return { outcome: "failed", seal: null };
    // A JSON body cut by the time limit is no answer: a failure, never the billed 200 with no number.
    if (data === null && request.signal.aborted) return { outcome: "failed", seal: null };
    // A billed 200 with no number: the next ones would be billed the same way, so stop.
    const seal = sealOf(data);
    return { outcome: seal ? "sealed" : "stop", seal };
  } catch {
    return { outcome: "failed", seal: null };
  } finally {
    clearTimeout(limit);
    signal.removeEventListener("abort", abort);
  }
}

// ─── The provider ────────────────────────────────────────────────────────────

const TextSimContext = createContext<TextSimApi | null>(null);

export function TextSimProvider({
  seals,
  onSealed,
  children,
}: {
  seals: WireSimSealMap;
  onSealed: (key: string, seal: SimSeal) => void;
  children: ReactNode;
}) {
  const [sim, setSim] = useState<SimState>(IDLE);
  // The event-side copies. `simRef` is written together with every `setSim`; the other two follow
  // each commit (layout effect, so a tap right after a result already sees its seal).
  const simRef = useRef<SimState>(IDLE);
  const sealsRef = useRef<WireSimSealMap>(seals);
  const onSealedRef = useRef(onSealed);
  const aliveRef = useRef(false);
  const inflightRef = useRef<AbortController | null>(null);
  // The steps of the run in flight, by its key (spec 2026-12-07 §5); null when none runs.
  const [runSteps, setRunSteps] = useState<{ key: string; steps: RunStep[] } | null>(null);
  // `resultOf`'s models, one per seal object: the sheet's ring memoises its layout on the model and a
  // batch's ticks re-render the sheet, so an unchanged seal gives back the same model (a new seal is a
  // new object, so it gets a new one).
  const resultsRef = useRef(new WeakMap<object, TextResultModel | null>());

  useLayoutEffect(() => {
    sealsRef.current = seals;
    onSealedRef.current = onSealed;
  });

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      inflightRef.current?.abort();
      inflightRef.current = null;
    };
  }, []);

  const commit = useCallback((next: SimState) => {
    simRef.current = next;
    setSim(next);
  }, []);

  /** Run the queue to empty, one request at a time. A second call while one runs returns at once:
   *  the loop already in flight picks up whatever was enqueued behind it. */
  const drain = useCallback(async () => {
    for (;;) {
      const s = simRef.current;
      const [item, ...rest] = s.queue;
      if (!aliveRef.current || s.running || !item) return;
      commit({ ...s, running: item, queue: rest });
      setRunSteps({ key: item.key, steps: [] });
      const controller = new AbortController();
      inflightRef.current = controller;
      const { outcome, seal } = await runOne(item, controller.signal, (steps) => {
        if (aliveRef.current && !controller.signal.aborted) setRunSteps({ key: item.key, steps });
      });
      if (controller.signal.aborted || !aliveRef.current) return;
      inflightRef.current = null;
      setRunSteps(null);
      // One commit: the composer's map gets the seal as the row leaves "running".
      if (seal) onSealedRef.current(item.key, seal);
      commit(finished(simRef.current, item, outcome));
    }
  }, [commit]);

  const fireAll = useCallback(
    (items: { text: string; kind: TextKind }[]) => {
      const isDone = (key: string) => stopNumberOf(sealsRef.current[key]) !== null;
      const next = enqueued(simRef.current, items, isDone);
      if (next === simRef.current) return;
      commit(next);
      void drain();
    },
    [commit, drain],
  );

  const fire = useCallback((text: string, kind: TextKind) => fireAll([{ text, kind }]), [fireAll]);

  const api = useMemo<TextSimApi>(() => {
    const numberOf = (key: string) => stopNumberOf(seals[key]);
    return {
      stateOf(text) {
        const key = sealKey(text);
        const n = numberOf(key);
        if (n !== null) return { kind: "done", value: n };
        if (sim.running?.key === key) return { kind: "running" };
        if (sim.queue.some((i) => i.key === key)) return { kind: "waiting" };
        return { kind: "empty" };
      },
      failed(text) {
        const key = sealKey(text);
        return sim.failed.has(key) && numberOf(key) === null;
      },
      fire,
      fireAll,
      progress: (texts) => progressOf(sim, texts),
      stepsOf(text) {
        const key = sealKey(text);
        return runSteps && runSteps.key === key ? runSteps.steps : null;
      },
      resultOf(text) {
        const key = sealKey(text);
        if (numberOf(key) === null) return null;
        const seal = seals[key] as { population?: unknown };
        const cache = resultsRef.current;
        if (!cache.has(seal)) cache.set(seal, textResultOf(seal.population));
        return cache.get(seal) ?? null;
      },
      busy: sim.running !== null || sim.queue.length > 0,
    };
  }, [seals, sim, fire, fireAll, runSteps]);

  return <TextSimContext.Provider value={api}>{children}</TextSimContext.Provider>;
}

/** Null outside the provider: the cards then render their gauges disabled. */
export function useTextSim(): TextSimApi | null {
  return useContext(TextSimContext);
}
