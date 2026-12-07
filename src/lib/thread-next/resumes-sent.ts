"use client";

/**
 * resumes-sent.ts — the cut-off turns this tab has already asked to continue ("Retry the rest", spec
 * 2026-12-07-chat-turn-durability §4.5), by the cut-off turn's id.
 *
 * The chat stream notes a turn here the moment it posts its resume (`resumeOf`), and the turn's line
 * stops offering Retry the rest (`useResumeSent`):
 * - at once, so a second tap cannot ask for the same rest while the first is on its way (the route
 *   writes its `resumed` marker as the resume starts, but the thread is read again only at the fold);
 * - for good when the route refuses it (409: already continued, not the latest cut-off turn, or
 *   dispatch off), which a read of the thread cannot always show: the line decides "resumable" from
 *   its own turn's rows only.
 * A resume that fails any other way (a server error, the network) is forgotten (`forgetResumeSent`).
 * Kept for the tab's life; a reload draws the button again from the stored rows alone.
 */

import { useSyncExternalStore } from "react";

const sent = new Set<string>();
const listeners = new Set<() => void>();

/** A resume of cut-off turn `turnId` was posted from this tab. */
export function noteResumeSent(turnId: string): void {
  if (sent.has(turnId)) return;
  sent.add(turnId);
  for (const listener of listeners) listener();
}

/**
 * The resume of `turnId` failed before the route could decide (a server error, the network, a refused
 * session): forget it, so the stored turn decides again whether it offers Retry the rest.
 */
export function forgetResumeSent(turnId: string): void {
  if (!sent.delete(turnId)) return;
  for (const listener of listeners) listener();
}

/** Has this tab posted a resume of cut-off turn `turnId`? */
export function resumeSent(turnId: string): boolean {
  return sent.has(turnId);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `resumeSent(turnId)`, redrawn when it changes. */
export function useResumeSent(turnId: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => sent.has(turnId),
    () => false,
  );
}

/** For tests: forget every resume. */
export function forgetResumesSent(): void {
  sent.clear();
  for (const listener of listeners) listener();
}
