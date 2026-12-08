/**
 * guide-build-plan.ts — the guided build (funnel spec 3.3, screen 6). Pure.
 *
 * The first read is part 1's (`/start` holds it: the creator's TikTok account when they gave a handle, else the
 * described audience from their niche words; none means general viewers). When a read makes no audience:
 * a failure is retried once in the background; then (or at once when the read was too thin, which a retry
 * does not change) an account falls back to their words, and words fall back to general viewers. Each
 * fallback is said in one line.
 */
import { buildRequestOf, type BuildRequest } from "@/lib/audience-next/build-request";
import type { BuildState } from "@/lib/audience-next/build-state";

import { GENERAL_NOTICE } from "./guide-words";

export type GuideOutcome = "idle" | "running" | "ready" | "general";

export type NextMove =
  | { kind: "retry" | "describe"; request: BuildRequest; line: string | null }
  | { kind: "general"; line: string };

/** Tries of the same read before it falls back: the first, and one retry. */
const TRIES = 2;

/** The described audience from the creator's niche words (2–60 characters, part 1's rule), or none. */
export function wordsRequestOf(niche: string | null): BuildRequest | null {
  const words = niche?.trim() ?? "";
  return words.length >= 2 ? buildRequestOf("describe", words) : null;
}

/** One key per read: TikTok's handle key as before; the same @name on Instagram is another read. */
export function requestKey(request: BuildRequest): string {
  if (!("handle" in request)) return `description:${request.description}`;
  return request.platform === "instagram" ? `handle:instagram:${request.handle}` : `handle:${request.handle}`;
}

export function nextMoveAfter(outcome: "failed" | "thin", request: BuildRequest, tried: number, p: { niche: string | null }): NextMove {
  if (outcome === "failed" && tried < TRIES) return { kind: "retry", request, line: null };
  if ("handle" in request) {
    const words = wordsRequestOf(p.niche);
    if (words) return { kind: "describe", request: words, line: `We couldn't read @${request.handle}, so your viewers are built from your words.` };
    return { kind: "general", line: `We couldn't read @${request.handle}. ${GENERAL_NOTICE}` };
  }
  return { kind: "general", line: `We couldn't build from your words. ${GENERAL_NOTICE}` };
}

/** While the plan moves on from a failed or thin read, the screen keeps showing the build running. */
export function shownState(state: BuildState): BuildState {
  return state.phase === "failed" || state.phase === "thin" ? { ...state, phase: "running", sentence: null } : state;
}

export function sourceOf(input: { outcome: GuideOutcome; request: BuildRequest | null; tiktokHandle: string | null }): "account" | "words" | "general" {
  if (input.outcome === "general") return "general";
  if (input.request) return "handle" in input.request ? "account" : "words";
  return input.tiktokHandle ? "account" : "words";
}
