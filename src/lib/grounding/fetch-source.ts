/**
 * fetch-source.ts — a source chosen upstream, read by its row id (owner 2026-12-07: a script from a
 * hook keeps the hook's video). Same mapping as retrieval (`matchRowToExample`), so the receipt is
 * built by the same rules; the row was not matched against this run's query, so it carries no cosine.
 */
import { getCorpusClient, type SharedMatchRow } from "./corpus";
import { matchRowToExample } from "./retrieve";
import type { RetrievedExample } from "./types";

const COLUMNS =
  "id, platform, platform_video_id, video_url, cover_url, creator_handle, source_pool, trust_weight, " +
  "views, follower_count, outlier_multiplier, baseline_label, engagement_rate, posted_at, " +
  "proof_captured_at, niche, hook_archetype, format, visual_hook, editing_style, spoken_hook, " +
  "hook_template, hook_source, idea, template, why_it_works";

/** The statuses the match RPCs return (`t.status IN ('extracted','watched')`): a row they would never
 *  retrieve (metadata-only, failed) is not a source here either. */
const READABLE_STATUSES = ["extracted", "watched"];

export async function fetchTeardownExample(id: string): Promise<RetrievedExample | null> {
  const { data, error } = await getCorpusClient()
    .from("outlier_teardowns")
    .select(COLUMNS)
    .eq("id", id)
    .in("status", READABLE_STATUSES)
    .maybeSingle();
  if (error) throw new Error(`outlier_teardowns read failed: ${error.message}`);
  if (!data) return null;
  const row: SharedMatchRow = {
    ...(data as unknown as Omit<SharedMatchRow, "similarity" | "hook_techniques">),
    similarity: 0,
    hook_techniques: null,
  };
  return { ...matchRowToExample(row), similarity: null };
}
