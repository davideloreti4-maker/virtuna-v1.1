/**
 * fold-thread-summary.ts — the rolling summary's background fold (spec
 * docs/superpowers/specs/2026-12-08-chat-rolling-summary-design.md §5).
 *
 * After a chat turn, when the word-for-word tail of the chat's CURRENT VERSION PATH is past
 * FOLD_AT_ENTRIES, the oldest whole turns are folded into the summary by qwen3.8-flash (thinking off) and
 * one row is inserted naming exactly the path rows it covers. The newest question's turn is never folded:
 * it is the one Try again and Edit can still replace.
 *
 * Never throws. Every way out is a result, logged with the thread id: the turn that scheduled the fold
 * has already been delivered and saved, and a fold that fails is simply tried again after the next turn.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { getQwenClient, QWEN_SEED } from "@/lib/engine/qwen/client";
import { roleModel } from "@/lib/engine/qwen/roles";
import { createLogger } from "@/lib/logger";
import { loadMessages, type HydratedMessage } from "@/lib/threads/messages";
import { resolveVersions } from "@/lib/threads/turn-versions";
import { openChatPriorTurnsAll } from "@/lib/threads/chat-prior-turns";
import {
  fetchThreadSummaries,
  insertThreadSummary,
  type NewThreadSummary,
  type ThreadSummaryRow,
} from "@/lib/threads/thread-summary-store";
import {
  FOLD_AT_ENTRIES,
  FOLD_SYSTEM_PROMPT,
  FOLD_TIMEOUT_MS,
  SUMMARY_MAX_CHARS,
  foldBoundary,
  foldTranscript,
  pathKey,
  pickValidSummary,
} from "@/lib/threads/thread-summary";

const log = createLogger({ module: "threads.fold-summary" });

export type FoldComplete = (system: string, user: string, signal: AbortSignal) => Promise<string>;

export interface FoldDeps {
  /** The thread's rows, oldest first. Default: `loadMessages` with the service client. */
  loadRows?: (threadId: string) => Promise<HydratedMessage[]>;
  /** The thread's newest summaries, newest first; throws on a failed read. Default: `fetchThreadSummaries` with the service client. */
  readSummaries?: (threadId: string) => Promise<ThreadSummaryRow[]>;
  /** The model call. Default: qwen3.8-flash, thinking off. */
  complete?: FoldComplete;
  /** Default: `insertThreadSummary` (service client). */
  insert?: (row: NewThreadSummary) => Promise<void>;
  timeoutMs?: number;
}

export type FoldResult =
  | { status: "folded"; foldedRows: number }
  | { status: "skipped"; reason: "not-due" | "no-boundary" }
  | { status: "failed"; reason: string };

const defaultComplete: FoldComplete = async (system, user, signal) => {
  const completion = await getQwenClient().chat.completions.create(
    {
      model: roleModel("utility"),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.2,
      seed: QWEN_SEED,
      max_tokens: 1_200,
      enable_thinking: false, // DashScope extension: qwen3.8-flash thinks when the field is missing: a small JSON call 2–3x slower, max_tokens ignored, measured 2026-12-06
    } as never,
    { signal },
  );
  const { choices, usage } = completion as {
    choices?: Array<{ message?: { content?: string | null }; finish_reason?: string | null }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  // How the call ended ("length" = cut at max_tokens) and what it cost, for the live sample (spec §10.2).
  log.info("thread summary: model answered", {
    model: roleModel("utility"),
    finishReason: choices?.[0]?.finish_reason ?? null,
    promptTokens: usage?.prompt_tokens ?? null,
    completionTokens: usage?.completion_tokens ?? null,
  });
  return choices?.[0]?.message?.content ?? "";
};

/**
 * The summary as written, without a <think> block, trimmed, clipped to the table's CHECK. Clipped on code
 * points, as the CHECK's `char_length` counts: a clip on UTF-16 units can split a surrogate pair, and
 * PostgREST refuses the lone half.
 */
function cleanSummary(raw: string): string {
  const t = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  return Array.from(t).slice(0, SUMMARY_MAX_CHARS).join("");
}

/**
 * Folds the oldest whole turns of `threadId`'s current version path when the tail is past FOLD_AT_ENTRIES.
 * Reads and writes with the service client (bypasses RLS): the caller must already have proved the thread
 * is the creator's.
 */
export async function foldThreadSummary(threadId: string, deps: FoldDeps = {}): Promise<FoldResult> {
  const loadRows = deps.loadRows ?? ((id: string) => loadMessages(id, createServiceClient()));
  const readSummaries = deps.readSummaries ?? ((id: string) => fetchThreadSummaries(createServiceClient(), id));
  const complete = deps.complete ?? defaultComplete;
  const insert = deps.insert ?? ((row: NewThreadSummary) => insertThreadSummary(row));
  const timeoutMs = deps.timeoutMs ?? FOLD_TIMEOUT_MS;
  try {
    const [rows, stored] = await Promise.all([loadRows(threadId), readSummaries(threadId)]);
    // The current version path, never the raw rows (spec §6.1).
    const { rows: path, last } = resolveVersions(rows);
    const previous = pickValidSummary(path, stored);
    const coverage = previous?.folded_rows ?? 0;
    if (openChatPriorTurnsAll(path.slice(coverage)).length <= FOLD_AT_ENTRIES) {
      log.info("thread summary: not due", { threadId, coverage, reason: "not-due" });
      return { status: "skipped", reason: "not-due" };
    }
    const newestQuestion = last ? path.indexOf(last.members[last.current]!.rows[0]!) : -1;
    const k = foldBoundary(path, coverage, newestQuestion);
    if (k === null) {
      log.info("thread summary: no boundary to fold at", { threadId, coverage });
      return { status: "skipped", reason: "no-boundary" };
    }
    const input = foldTranscript(previous?.summary ?? null, openChatPriorTurnsAll(path.slice(coverage, k)));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    (timer as { unref?: () => void }).unref?.();
    let raw: string;
    try {
      raw = await complete(FOLD_SYSTEM_PROMPT, input, controller.signal);
    } finally {
      clearTimeout(timer);
    }
    const summary = cleanSummary(raw);
    if (!summary) {
      log.error("thread summary: the model returned nothing", { threadId, coverage, boundary: k });
      return { status: "failed", reason: "empty-output" };
    }
    await insert({
      thread_id: threadId,
      path_key: pathKey(path.slice(0, k)),
      folded_rows: k,
      through_row_id: path[k - 1]!.id,
      summary,
      model: roleModel("utility"),
    });
    log.info("thread summary: folded", { threadId, from: coverage, foldedRows: k, chars: summary.length });
    return { status: "folded", foldedRows: k };
  } catch (err) {
    log.error("thread summary: fold failed", { threadId, error: String(err) });
    return { status: "failed", reason: String(err) };
  }
}
