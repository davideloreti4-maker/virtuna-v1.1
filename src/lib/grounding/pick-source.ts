/**
 * pick-source.ts — the ONE proven video a hooks / ideas / script run is built on (owner 2026-12-07:
 * "when generating something I always want it to work off of a proven video").
 *
 * Rule, in order: a row the creator can open (handle + link); one that may be called proven with
 * its number (>= MIN_OUTLIER_MULTIPLIER, WARRANT vs CLAIM); the closest by a MEASURED cosine (a
 * scraped row carries null by design and ranks after any measured one); the larger multiplier; and
 * on a full tie the retrieval's own order. Pure, no LLM: the pick adds no wait.
 */
import { MIN_OUTLIER_MULTIPLIER } from "./outlier-gate";
import type { RetrievedExample } from "./types";

function isProven(ex: RetrievedExample): boolean {
  return typeof ex.multiplier === "number" && Number.isFinite(ex.multiplier) && ex.multiplier >= MIN_OUTLIER_MULTIPLIER;
}

function closeness(ex: RetrievedExample): number {
  return typeof ex.similarity === "number" && Number.isFinite(ex.similarity) ? ex.similarity : -1;
}

/** Is `a` a better source than `b`? Strictly better only, so ties keep the earlier row. */
function better(a: RetrievedExample, b: RetrievedExample): boolean {
  const pa = isProven(a);
  const pb = isProven(b);
  if (pa !== pb) return pa;
  const ca = closeness(a);
  const cb = closeness(b);
  if (ca !== cb) return ca > cb;
  return (a.multiplier ?? 0) > (b.multiplier ?? 0);
}

export function pickSource(examples: readonly RetrievedExample[]): RetrievedExample | null {
  let best: RetrievedExample | null = null;
  for (const ex of examples) {
    if (!ex.handle || !ex.videoUrl) continue;
    if (best === null || better(ex, best)) best = ex;
  }
  return best;
}
