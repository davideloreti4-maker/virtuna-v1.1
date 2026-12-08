"use client";

import { useState } from "react";

import { stopWords, type GaugeState } from "./answer-gauge";

/**
 * One text's test, said as it lands (a polite live region's words): shared by the detail sheet's "Your
 * audience" (`sheet-audience.tsx`), the script card's opening (`script-answer.tsx`) and the remix card's
 * hook (`remix-answer.tsx`). The pack card says several rows at once and keeps its own (`pack-answer.tsx`).
 */

/** The test's status as the region compares it: its number, a failure, or the state it is in. */
function statusOf(state: GaugeState, failed: boolean): string {
  if (state.kind === "done") return `done:${Math.round(state.value)}`;
  if (failed) return "failed";
  return state.kind;
}

/**
 * What changed, in words: the number that landed, or a failure; "" when a new test starts (the region is
 * cleared, so the same words can be said again); null when there is nothing to say (the queue moving on,
 * waiting → running, is not news). With `prefix` the words say whose test it is, as the pack card's do
 * ("The opening: 41% would stop to watch", "The opening: couldn't test"); without, "41% would stop to
 * watch" and "Couldn't test".
 */
function newsOf(was: string, is: string, prefix: string | null): string | null {
  if (is.startsWith("done:")) {
    const words = stopWords(Number(is.slice("done:".length)));
    return prefix ? `${prefix}: ${words}` : words;
  }
  if (is === "failed") return prefix ? `${prefix}: couldn't test` : "Couldn't test";
  const busy = (s: string) => s === "waiting" || s === "running";
  return busy(is) && !busy(was) ? "" : null;
}

/**
 * The live words: compared with the last render's (state kept, not an effect: React's "adjust state when a
 * prop changes", as the pack card's), so the first render, tested or not, says nothing.
 */
export function useLandedNews(state: GaugeState, failed: boolean, prefix: string | null = null): string {
  const signature = statusOf(state, failed);
  const [last, setLast] = useState(signature);
  const [news, setNews] = useState("");
  if (signature !== last) {
    setLast(signature);
    const said = newsOf(last, signature, prefix);
    if (said !== null) setNews(said);
  }
  return news;
}
