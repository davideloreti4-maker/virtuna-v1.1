/**
 * question-run.ts — a run's progress, kept on its question row (spec 2026-12-07 §3.3b, fix B), and an
 * answer's steps on a row already written.
 *
 * A creator who reloads mid-run, or opens the chat on another device, has no stream to read: the
 * thread's 3-second reopen poll (composer.tsx) reads the question row instead. The row's body gains
 * `run: { skill, startedAt, steps, ended?, analysisId? }` in the object form; its blocks are never
 * touched, so every reader of the blocks (`unwrapBody`) is unchanged.
 *
 * WHO WRITES A QUESTION ROW, and why whole-body rewrites are safe:
 *  - `questionRunWriter` (the routes that store their own question: hooks, ideas, script, chat, the
 *    account read) rewrites the whole body from the row as it was stored. Safe because nothing else
 *    writes that row while its run is out: its blocks never change after insert, and its `run` is this
 *    writer's alone (one recorder per request; a Retry gets a new writer from the re-returned row).
 *  - `recentQuestionRunWriter` (remix, explore: the client stored the question) reads the row once,
 *    when it finds it, then owns its `run` the same way; the row's own start and skill are kept. It
 *    takes only a question that started around its own creation, is still the chat's last message, and
 *    whose run has not ended: the route's first write usually comes before the client's store lands,
 *    and the chat's last question then is the PREVIOUS run's, which must never be taken for this one.
 *  - `stampRecentVideoRun` (Task 10) writes only `test` rows, which no recorder writes (a video's run
 *    is not recorded here). The two kinds never meet, so they cannot clobber each other.
 *
 * Writes use the service client (the caller holds a row of the session's own chat). A failed write is
 * logged and the run goes on: progress is a courtesy, the answer is the product.
 */

import { createServiceClient } from "@/lib/supabase/service";
import { parseStoredRun, type RunStep, type StoredRun } from "@/lib/tools/run-steps";
import type { Json } from "@/types/database.types";

/** The window a client-stored question's run is looked for in: the reopened wait's (composer.tsx REOPENED_WAIT_MS). */
export const RECENT_QUESTION_MS = 2 * 60_000;
/**
 * `run.startedAt` is set by the server instance that stored the question (`/api/threads/user-turn`); the
 * instance reading it may run a little behind, so a start this far in its future still counts as now.
 */
const CLOCK_SKEW_MS = 5_000;
/**
 * How long before a client-stored question's writer was created the question may have started and still
 * be this run's. The composer sends the question's store and the run's request together, and the run's
 * route does its own checks (auth, credits, the chat, a cold start) before it creates the writer, so the
 * question can start first. A previous run's question is older than this, or followed by its answer, or
 * ended. Narrower risks missing this run's question (its progress is then not kept); wider risks taking
 * the previous one (its run would be overwritten), which the other two checks mostly rule out.
 */
const QUESTION_LEAD_MS = 10_000;

/** The body in the object form, or null when it holds no blocks. */
function objectBody(body: unknown): Record<string, unknown> | null {
  if (Array.isArray(body)) return { blocks: body };
  if (body && typeof body === "object" && Array.isArray((body as { blocks?: unknown }).blocks)) return { ...(body as Record<string, unknown>) };
  return null;
}

/** The body with its run set (either stored form in, the object form out), or null for a body with no blocks. */
export function withRun(body: unknown, run: StoredRun): Record<string, unknown> | null {
  const base = objectBody(body);
  return base ? { ...base, run } : null;
}

async function writeBody(id: string, body: Record<string, unknown>, what: string): Promise<void> {
  const { error } = await createServiceClient()
    .from("messages")
    .update({ body: body as unknown as Json })
    .eq("id", id);
  if (error) console.warn(`[run-steps] ${what} write failed for ${id}: ${error.message}`);
}

/**
 * The writer for one question row the route just stored: each call stores the run as it stands then.
 * Undefined when there is no row to write to (a chat resume, a chat with no thread) or the row came
 * back without its body.
 */
export function questionRunWriter(
  row: { id?: unknown; body?: unknown } | null | undefined,
): ((run: StoredRun) => Promise<void>) | undefined {
  if (!row || typeof row.id !== "string" || !objectBody(row.body)) return undefined;
  const id = row.id;
  const body = row.body;
  return async (run) => {
    const next = withRun(body, run);
    if (!next) return;
    try {
      await writeBody(id, next, "question run");
    } catch (err) {
      console.warn(`[run-steps] question run write failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    }
  };
}

export interface RecentQuestion {
  id: string;
  body: unknown;
  run: StoredRun;
}

/**
 * The chat's last message, when it is a question whose run is `skill`'s, has not ended, and began inside
 * `withinMs` — else null. The last message only: a newer question (with another run, or none) means
 * this run's question is not the one on screen, and an answer after it means its run is over; either
 * way a write there would hit the wrong row.
 */
export async function findRecentQuestion(
  threadId: string,
  skill: string,
  withinMs: number,
  now: number = Date.now(),
): Promise<RecentQuestion | null> {
  const { data, error } = await createServiceClient()
    .from("messages")
    .select("*")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.warn(`[run-steps] reading the latest question failed for ${threadId}: ${error.message}`);
    return null;
  }
  if (!data) return null;
  const row = data as { id: string; role: unknown; body: unknown };
  if (row.role !== "user") return null;
  const run = parseStoredRun((row.body as { run?: unknown } | null)?.run);
  if (!run || run.skill !== skill || run.ended) return null;
  const age = now - Date.parse(run.startedAt);
  return age >= -CLOCK_SKEW_MS && age <= withinMs ? { id: row.id, body: row.body, run } : null;
}

/**
 * The writer for a question the CLIENT stored (`/api/threads/user-turn` with `skill`: remix, explore).
 * The client's store races the route's first step, so each call looks for the row until it finds it
 * (a call before then writes nothing); once found, the row is kept and its run rewritten on each call,
 * on the row's own skill and start. Only a question that started no earlier than `QUESTION_LEAD_MS`
 * before this writer was created is this run's: until the new question lands, the chat's last question
 * may be the previous run's (a second remix inside the window), and that one is left alone and never
 * kept — the next call looks again. Never throws.
 */
export function recentQuestionRunWriter(
  threadId: string,
  skill: string,
  withinMs: number = RECENT_QUESTION_MS,
): (run: StoredRun) => Promise<void> {
  const notBefore = Date.now() - QUESTION_LEAD_MS;
  let found: RecentQuestion | null = null;
  return async (run) => {
    try {
      if (!found) {
        const hit = await findRecentQuestion(threadId, skill, withinMs);
        if (hit && Date.parse(hit.run.startedAt) >= notBefore) found = hit;
      }
      if (!found) return;
      const next = withRun(found.body, { ...run, skill: found.run.skill, startedAt: found.run.startedAt });
      if (next) await writeBody(found.id, next, "client question run");
    } catch (err) {
      console.warn(`[run-steps] client question run write failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    }
  };
}

/**
 * An answer's steps on a row already written (a chat turn whose rows were written before its last step:
 * its run rows, when it wrote no text row). Never throws.
 */
export async function writeAnswerSteps(
  row: { id?: unknown; body?: unknown } | null | undefined,
  steps: readonly RunStep[],
): Promise<void> {
  if (!row || typeof row.id !== "string" || steps.length === 0) return;
  const base = objectBody(row.body);
  if (!base) return;
  try {
    await writeBody(row.id, { ...base, steps }, "answer steps");
  } catch (err) {
    console.warn(`[run-steps] answer steps write failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
  }
}
