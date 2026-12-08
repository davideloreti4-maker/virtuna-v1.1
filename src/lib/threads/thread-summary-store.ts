/**
 * thread-summary-store.ts — reads and writes a chat's rolling summaries (spec
 * docs/superpowers/specs/2026-12-08-chat-rolling-summary-design.md §7).
 *
 * Insert-only: a fold adds a row, nothing is ever updated, so two folds racing each leave a valid row and
 * the reader takes the newest valid one. WHICH row stands for the chat's current path is decided by
 * `pickValidSummary` (thread-summary.ts), never here.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { createLogger } from "@/lib/logger";
import type { Database } from "@/types/database.types";

const log = createLogger({ module: "threads.summary-store" });

export type ThreadSummaryRow = Database["public"]["Tables"]["thread_summaries"]["Row"];
export type NewThreadSummary = Pick<
  ThreadSummaryRow,
  "thread_id" | "path_key" | "folded_rows" | "through_row_id" | "summary" | "model"
>;

/** How many of a thread's newest summary rows a turn reads (spec §4.2). */
export const SUMMARIES_READ = 5;

/**
 * A thread's newest summaries, newest first. Throws on a failed read, naming the thread: supabase-js
 * RETURNS a failed read rather than throwing, and the fold must stop on one rather than read it as "no
 * summary" (spec §8). The route reads through `readThreadSummaries` instead.
 */
export async function fetchThreadSummaries(
  client: SupabaseClient<Database>,
  threadId: string,
): Promise<ThreadSummaryRow[]> {
  const { data, error } = await client
    .from("thread_summaries")
    .select("*")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(SUMMARIES_READ);
  if (error) {
    throw new Error(`fetchThreadSummaries: failed for thread_id=${threadId}: ${error.message}`);
  }
  return (data ?? []) as ThreadSummaryRow[];
}

/**
 * A thread's newest summaries, newest first. Never throws: a missing table (the migration not applied yet)
 * or a failed read is logged and read as "no summary", so the turn runs as it would without one.
 */
export async function readThreadSummaries(
  client: SupabaseClient<Database>,
  threadId: string,
): Promise<ThreadSummaryRow[]> {
  try {
    return await fetchThreadSummaries(client, threadId);
  } catch (err) {
    log.error("thread summaries: read failed", { threadId, error: String(err) });
    return [];
  }
}

/**
 * One new summary row (service client). supabase-js RETURNS a failed write (a CHECK, a missing table)
 * rather than throwing, so the error is checked and thrown here: a swallowed write stores nothing.
 */
export async function insertThreadSummary(
  row: NewThreadSummary,
  client: SupabaseClient<Database> = createServiceClient(),
): Promise<void> {
  const { error } = await client.from("thread_summaries").insert(row);
  if (error) {
    throw new Error(`insertThreadSummary: failed for thread_id=${row.thread_id}: ${error.message}`);
  }
}
