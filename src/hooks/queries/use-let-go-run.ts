"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { holdLetGo, reportLetGoRunEnded } from "@/lib/thread-next/let-go-runs";
import type { LeftRunSink } from "@/lib/thread-next/left-runs";
import { applyStepFrame, type RunStep } from "@/lib/tools/run-steps";

/**
 * The let-go machinery of the chat's stream hooks, in one place: a run the creator leaves (a thread
 * switch, or leaving /home mid-run) goes on in the background, its request open to its end so its
 * route stays alive to store the result in the chat it was started in (`let-go-runs`). Stop is what
 * ends a run.
 *
 * The hook keeps its own `abortRef` (the request in flight; null once its stream has ended) and
 * `isMountedRef`, and calls this right after declaring them. Per request:
 * - `begin()`, right after the request's controller is put in `abortRef`: its number, `isLive` (which
 *   every frame and every state update of that request reads: mounted, and still the live one), and its
 *   step feed (`steps`);
 * - `finish(gen)`, in the request's `finally`: a request that was let go has its hold released and its
 *   end told (`reportLetGoRunEnded`), so the chat list is read again; its left run ends.
 * `detach()` lets the request in flight go (a thread switch).
 *
 * Steps (spec 2026-12-07 §4, fix A): each request keeps the steps its `run-step` frames report, drawn
 * through `setSteps` while it is the live run. A run let go is handed to `onLeave` with the steps it
 * reached; when that returns a sink (the composer's left-runs entry), the reader goes on decoding,
 * writes every later step there and draws nothing else. With no sink (no `onLeave`, flag off) it reads
 * on to the end and drops every frame, as before.
 *
 * The mount effect also owns `isMountedRef`. Unmounted mid-run, the run is let go as a switch lets it
 * go. Mounted again, the same hook (a dev remount: Fast Refresh re-runs effects), it takes back the run
 * its cleanup let go a moment ago, so its frames draw again and its end clears `isStreaming`; its left
 * run, if any, ends. A real unmount never comes back.
 */

export interface LeftRunHandoff {
  steps: RunStep[];
  /** When the request began (ms): a returning thread's "about N s" counts from it. */
  startedAt: number;
}

export interface LetGoOptions {
  /** The hook's steps setter: the live request's steps are drawn through it. */
  setSteps?: (steps: RunStep[]) => void;
  /** Asked once per run let go: where its later steps are written (null: nowhere, drop them). */
  onLeave?: (handoff: LeftRunHandoff) => LeftRunSink | null;
}

/** What a stream hook takes from the composer. */
export interface StreamHookOptions {
  onLeave?: LetGoOptions["onLeave"];
}

/** One request's steps. */
export interface StepFeed {
  /** A `run-step` frame's data: applied; drawn while live; written to the left run once let go. */
  frame: (data: unknown) => void;
  /** Still worth decoding: live, or let go into a left run. */
  wanted: () => boolean;
}

export interface LetGoRun {
  begin: () => { gen: number; isLive: () => boolean; steps: StepFeed };
  finish: (gen: number) => void;
  detach: () => void;
}

type Feed = { steps: RunStep[]; startedAt: number; sink: LeftRunSink | null };

/** Hand the request numbered `gen` to its left run, once. A failing `onLeave` is logged and hands it to nowhere. */
function handOff(feeds: Map<number, Feed>, gen: number, onLeave: LetGoOptions["onLeave"]): void {
  const feed = feeds.get(gen);
  if (!feed || feed.sink || !onLeave) return;
  try {
    feed.sink = onLeave({ steps: feed.steps, startedAt: feed.startedAt });
  } catch (err) {
    console.warn("[let-go] onLeave threw; the run's later steps are dropped", err);
    feed.sink = null;
  }
}

export function useLetGoRun(
  abortRef: RefObject<AbortController | null>,
  isMountedRef: RefObject<boolean>,
  opts: LetGoOptions = {},
): LetGoRun {
  // The live request's number: bumped by each start and by each let-go.
  const genRef = useRef(0);
  // The requests let go while still out, by number, each with its hold (`holdLetGo`: ended at the
  // limit, or as the oldest of too many), so their end can be told.
  const letGoRef = useRef(new Map<number, () => void>());
  // The run the unmount let go, for a remount of this same hook to take back (dev only).
  const remountRef = useRef<{ gen: number; controller: AbortController } | null>(null);
  // Each request's steps, by number, until it ends.
  const feedsRef = useRef(new Map<number, Feed>());
  // The latest options (a new object each render), for the requests and the cleanup.
  const optsRef = useRef(opts);
  useLayoutEffect(() => {
    optsRef.current = opts;
  });

  useEffect(() => {
    isMountedRef.current = true;
    // The same Maps and ref for the hook's life (never replaced), held here for the cleanup.
    const letGo = letGoRef.current;
    const feeds = feedsRef.current;
    const options = optsRef;
    const back = remountRef.current;
    if (back && genRef.current === back.gen + 1) {
      remountRef.current = null;
      const hold = letGo.get(back.gen);
      if (hold) {
        letGo.delete(back.gen);
        hold();
      }
      // Taken back: drawn again, so its left run ends here.
      const feed = feeds.get(back.gen);
      if (feed?.sink) {
        feed.sink.end();
        feed.sink = null;
      }
      genRef.current = back.gen;
      abortRef.current = back.controller;
    }
    return () => {
      isMountedRef.current = false;
      if (abortRef.current) {
        handOff(feeds, genRef.current, options.current.onLeave);
        letGo.set(genRef.current, holdLetGo(abortRef.current));
        remountRef.current = { gen: genRef.current, controller: abortRef.current };
      }
      genRef.current += 1;
      abortRef.current = null;
    };
  }, [abortRef, isMountedRef]);

  return useMemo<LetGoRun>(
    () => ({
      begin: () => {
        const gen = ++genRef.current;
        const feed: Feed = { steps: [], startedAt: Date.now(), sink: null };
        feedsRef.current.set(gen, feed);
        const isLive = () => isMountedRef.current && genRef.current === gen;
        optsRef.current.setSteps?.([]);
        return {
          gen,
          isLive,
          steps: {
            frame: (data) => {
              const next = applyStepFrame(feed.steps, data);
              if (next === feed.steps) return;
              feed.steps = next;
              if (isLive()) optsRef.current.setSteps?.(next);
              else feed.sink?.steps(next);
            },
            wanted: () => isLive() || feed.sink !== null,
          },
        };
      },
      finish: (gen) => {
        const feed = feedsRef.current.get(gen);
        feedsRef.current.delete(gen);
        // Its end told first (the composer reads its chat again at once), then its left run ends: the
        // reopened wait keeps the steps it last drew until that read brings the answer in.
        const hold = letGoRef.current.get(gen);
        if (hold) {
          letGoRef.current.delete(gen);
          hold();
          reportLetGoRunEnded();
        }
        feed?.sink?.end();
        // Ended: nothing left for a remount to take back.
        if (remountRef.current?.gen === gen) remountRef.current = null;
      },
      detach: () => {
        if (abortRef.current) {
          handOff(feedsRef.current, genRef.current, optsRef.current.onLeave);
          letGoRef.current.set(genRef.current, holdLetGo(abortRef.current));
        }
        genRef.current += 1;
        abortRef.current = null;
      },
    }),
    [abortRef, isMountedRef],
  );
}
