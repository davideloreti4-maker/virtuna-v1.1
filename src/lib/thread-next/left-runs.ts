/**
 * left-runs.ts — the runs this tab let go mid-way, and the steps each has reached since
 * (spec 2026-12-07 §4, fix A).
 *
 * A thread switch (or leaving /home) lets a run go on in the background (`detach`, `use-let-go-run`):
 * its request stays open so its route stores the answer in the chat it was asked in. Its reader used to
 * drop every frame, so a creator who came back to that chat mid-run saw "Thinking" with no steps. Now
 * the reader keeps writing the run's steps here, keyed by the CHAT (decision 12: an anchored hooks or
 * script run and the account read store words the composer never typed, so the question's words cannot
 * key it), and the composer's reopened wait draws them (`useSyncExternalStore`). One per chat: a newer run
 * let go in that chat replaces it. An entry ends when its request ends; the chat's 3-second read then
 * brings the answer in.
 *
 * Module state, on purpose (as `let-go-runs.ts`, `runs-ended-here.ts`): it outlives the composer's
 * mounts for the tab's life. No React.
 */

import type { RunStep } from "@/lib/tools/run-steps";

export interface LeftRun {
  threadId: string;
  /** The run's kind as the thread names it, when it was let go. */
  skill: string;
  /** When its request began (ms): the returning wait's "about N s" counts from it. */
  startedAt: number;
  steps: RunStep[];
}

/** Where a let-go run's reader writes. */
export interface LeftRunSink {
  steps: (steps: RunStep[]) => void;
  end: () => void;
}

const runs = new Map<string, LeftRun>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of [...listeners]) listener();
};

/** Keep a run let go; a newer run in the same chat takes its place. */
export function leaveRun(run: LeftRun): LeftRunSink {
  const key = run.threadId;
  let entry: LeftRun = { ...run };
  runs.set(key, entry);
  tell();
  let ended = false;
  return {
    steps(steps) {
      if (ended || runs.get(key) !== entry) return;
      entry = { ...entry, steps };
      runs.set(key, entry);
      tell();
    },
    end() {
      if (ended) return;
      ended = true;
      if (runs.get(key) === entry) {
        runs.delete(key);
        tell();
      }
    },
  };
}

/** The run let go in this chat, or null. The same object until it changes. */
export function leftRunFor(threadId: string | null | undefined): LeftRun | null {
  if (!threadId) return null;
  return runs.get(threadId) ?? null;
}

/** Hear every change. Returns the way to stop. */
export function subscribeLeftRuns(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** For tests: forget every run. */
export function forgetLeftRuns(): void {
  runs.clear();
  tell();
}
