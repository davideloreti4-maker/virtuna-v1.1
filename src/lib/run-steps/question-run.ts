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
 *    account read) rewrites the whole body from the row as it was stored. Safe because its blocks never
 *    change after insert, and its `run` belongs to one run at a time: a same-text Retry gets the same
 *    row back and a new writer, and the newer run owns the row — a write from a run that started
 *    before the stored one is refused (a stopped hooks / ideas / script run still ends on the server).
 *  - `recentQuestionRunWriter` (remix, explore: the client stored the question) reads the row once,
 *    when it finds it, then owns its `run` the same way; the row's own start and skill are kept. It
 *    takes only a question that started around its own creation, is still the chat's last message, and
 *    whose run has not ended: the route's first write usually comes before the client's store lands,
 *    and the chat's last question then is the PREVIOUS run's, which must never be taken for this one.
 *  - `restartQuestionRun` (`/api/threads/user-turn` with `retry`: a remix or explore Retry) writes the
 *    row once, before the Retry's run goes out: a new start, no steps, not ended. The failed run before
 *    it is over (its `error` or `fail` stored `ended` before its stream closed), so its writer writes no
 *    more, and the Retry's writer takes the row. A run the client lost but the server still runs (a
 *    dropped connection) can still write its own start back over it: the Retry's progress is then not
 *    kept, nothing else is lost.
 *  - `stampRecentVideoRun` (`/api/analyze`) writes only `test` rows, which no recorder writes (a video's
 *    run is not recorded here). The two kinds never meet, so they cannot clobber each other. It takes a
 *    row only while it is the chat's latest message of any role (never one with an answer after it),
 *    its run not ended, not yet stamped, and begun inside `VIDEO_STAMP_WINDOW_MS`.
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

/** True when the row took the body; a refused write is logged here and reported false. */
async function writeBody(id: string, body: Record<string, unknown>, what: string): Promise<boolean> {
  const { error } = await createServiceClient()
    .from("messages")
    .update({ body: body as unknown as Json })
    .eq("id", id);
  if (error) console.warn(`[run-steps] ${what} write failed for ${id}: ${error.message}`);
  return !error;
}

/**
 * The run stored on a row now, or null when it holds none (or none that parses). Throws on a read error.
 */
async function storedRunOf(id: string): Promise<StoredRun | null> {
  const { data, error } = await createServiceClient().from("messages").select("body").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return parseStoredRun((data as { body?: { run?: unknown } | null } | null)?.body?.run);
}

/**
 * The writer for one question row the route just stored: each call stores the run as it stands then.
 * Undefined when there is no row to write to (a chat resume, a chat with no thread) or the row came
 * back without its body.
 *
 * ONE ROW, TWO RUNS: a same-text Retry gets the same row back (`insertUserTurnUnlessRepeat`), and
 * hooks, ideas and script keep running on the server after Stop, so the first run can still write
 * after the Retry's run started. The newer run owns the row: its first write replaces the stored run,
 * start included (plan decision 8: the reopen window counts from the Retry), and a write whose run
 * started before the stored one is refused — from then on that writer writes nothing. A read that
 * fails leaves the write to go ahead (the row is this run's unless a newer run is SEEN on it). A write
 * that lands between another writer's read and its write can still be covered by it; the newer run's
 * next write restores its own.
 */
export function questionRunWriter(
  row: { id?: unknown; body?: unknown } | null | undefined,
): ((run: StoredRun) => Promise<void>) | undefined {
  if (!row || typeof row.id !== "string" || !objectBody(row.body)) return undefined;
  const id = row.id;
  const body = row.body;
  let superseded = false;
  return async (run) => {
    if (superseded) return;
    const next = withRun(body, run);
    if (!next) return;
    try {
      const stored = await storedRunOf(id).catch((err: unknown) => {
        console.warn(`[run-steps] reading the question's run failed for ${id} (writing anyway): ${err instanceof Error ? err.message : String(err)}`);
        return null;
      });
      if (stored && Date.parse(stored.startedAt) > Date.parse(run.startedAt)) {
        superseded = true;
        console.warn(`[run-steps] question ${id} belongs to a newer run (${stored.startedAt}); this run's (${run.startedAt}) writes stop`);
        return;
      }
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
 * A Retry of a run whose question the client stored (`/api/threads/user-turn` with `retry`): the row's
 * run starts again, as `run` gives it (the Retry's skill, the server's now, no steps, not ended), so
 * the Retry's route (`recentQuestionRunWriter`) takes the row and keeps the Retry's steps on it, and a
 * reload waits on the Retry, not on the failure before it (plan decision 8). The row's blocks are kept.
 * Never throws.
 */
export async function restartQuestionRun(
  row: { id?: unknown; body?: unknown } | null | undefined,
  run: StoredRun,
): Promise<void> {
  if (!row || typeof row.id !== "string") return;
  const next = withRun(row.body, run);
  if (!next) return;
  try {
    await writeBody(row.id, next, "restarted question run");
  } catch (err) {
    console.warn(`[run-steps] restarting the question's run failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
  }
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

/** A video test's question is stamped only while its run is this fresh (owner 2026-12-07, MUST-FIX C). */
export const VIDEO_STAMP_WINDOW_MS = 60_000;
/** The composer stores the question as the run starts; one more look after this long. */
const VIDEO_STAMP_RETRY_MS = 2_000;

/**
 * A video test's run, named on its question once it has an id (spec 2026-12-07 §4): a creator who
 * leaves and comes back sees the run's own card (`VideoRunning`), not "Thinking". The question is the
 * one the composer stored as the run was sent (`/api/threads/user-turn`, `skill: "test"`), and it is
 * taken only while it is the chat's LATEST message of ANY role — never a question with an assistant
 * message after it (its run is answered) or a newer question after it — its run is `test`'s, not ended,
 * not already stamped, and began inside `VIDEO_STAMP_WINDOW_MS` (`findRecentQuestion`). The client's
 * store races the `started` frame, so a miss (no such question, or only a stamped one) is looked at once
 * more after `retryMs`. Any other row — a newer question, an older run, one already stamped — is left
 * alone. Never throws; true when it stamped.
 */
export async function stampRecentVideoRun(
  threadId: string,
  analysisId: string,
  {
    withinMs = VIDEO_STAMP_WINDOW_MS,
    retryMs = VIDEO_STAMP_RETRY_MS,
    now = Date.now,
  }: { withinMs?: number; retryMs?: number; now?: () => number } = {},
): Promise<boolean> {
  // A question already stamped is a previous run's (a failed test sent again): a miss, like no question.
  const look = async () => {
    const hit = await findRecentQuestion(threadId, "test", withinMs, now());
    return hit && !hit.run.analysisId ? hit : null;
  };
  try {
    let found = await look();
    if (!found && retryMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryMs));
      found = await look();
    }
    if (!found) return false;
    const next = withRun(found.body, { ...found.run, analysisId });
    if (!next) return false;
    return await writeBody(found.id, next, "video run stamp");
  } catch (err) {
    console.warn(`[run-steps] video run stamp failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}
