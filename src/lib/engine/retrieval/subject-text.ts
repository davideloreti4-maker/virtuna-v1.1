/**
 * D-06 subject-text formula for corpus retrieval, model-free.
 *
 * Single source of truth for the embedding subject text. Its one caller today is predict time
 * (retrieval-stage.ts): scripts/embed-corpus.ts no longer embeds (its --backfill is disabled until
 * the M2 corpus re-embed). Whatever embeds the corpus next MUST build its text here too —
 * cosine similarity is only meaningful when both sides go through this function.
 *
 * Moved here verbatim from retrieval/embedder.ts (the Gemini embedder, a stub that
 * always threw) when that file was deleted on 2026-12-10.
 */

const CAPTION_MAX_CHARS = 500;

/**
 * D-06 subject text — SINGLE SOURCE OF TRUTH.
 * MUST be byte-identical at backfill time (Plans 05 + Path 1/Path 2 auto-embed)
 * and predict time (Plan 04 retrieval-stage).
 *
 * Formula: "[niche:{primary_slug}] @{handle}: {caption_or_empty}\n{space_joined_hashtags}"
 *  - primary_slug from training_corpus.niche OR Phase 4 wave0Result.niche.primary
 *    at predict time. (training_corpus uses 'edu'; predict-time uses 'education'
 *    — the alias inverts at backfill in orchestrator.ts per RESEARCH lines 1074.)
 *  - handle: lowercase; empty string when null
 *  - caption: max 500 chars; empty string when null
 *  - hashtags: each prefixed with #, space-joined; empty string when null
 *
 * Cosine similarity is meaningful ONLY when both sides go through this function.
 * Do NOT inline the formula.
 */
export function buildSubjectText(input: {
  primary_slug: string | null;
  creator_handle: string | null;
  caption: string | null;
  hashtags: string[] | null;
}): string {
  const slug = input.primary_slug ?? "";
  const handle = (input.creator_handle ?? "").toLowerCase();
  const caption = (input.caption ?? "").slice(0, CAPTION_MAX_CHARS);
  const tags = (input.hashtags ?? []).map((h) => `#${h}`).join(" ");
  return `[niche:${slug}] @${handle}: ${caption}\n${tags}`;
}
