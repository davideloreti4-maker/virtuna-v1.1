/**
 * apify-run.ts — start an actor run, wait for it, and never leave it running behind us.
 *
 * `.call()` hides a run's id until the run is over, so a caller that stopped waiting had nothing to
 * abort and the run went on. Measured 2026-12-08 (paid @garyvee Instagram build): Apify moved both
 * runs to another server (`migrating`, SIGTERM, SIGKILL, no restart within ~100 s), the build gave up
 * at its 180 s deadline, and both runs sat RUNNING until aborted by hand. Their default run timeouts
 * were 20,000 s and 30,000 s, holding 2 GB + 128 MB of the account's memory the whole time.
 *
 * So this starts the run itself and holds the id from the first moment. Every way out that leaves the
 * run unfinished aborts it, once, best effort, logged:
 *   - the wait ran out with the run still READY / RUNNING (the old `.call({ waitSecs })` result);
 *   - the caller gave up (`signal`: its own deadline, or a sibling run failing);
 *   - anything threw after the start;
 *   - the caller gave up before Apify even answered the start: the run is aborted once it exists.
 * Apify's own run `timeout` is the backstop for when this process cannot abort (the function was
 * killed): the run stops itself a minute after we stop waiting for it.
 *
 * A run is never restarted here: a paid run is never retried automatically.
 */
import type { ActorRun, ApifyClient, RunClient, StreamedLog } from "apify-client";

import { recordCost } from "@/lib/billing/cost-ledger";
import { trackUsageWrite } from "@/lib/billing/usage-context";
import { createLogger } from "@/lib/logger";
import { keepAlive } from "@/lib/server/keep-alive";
import { asApifyRunError } from "./apify-errors";

const log = createLogger({ module: "apify-run" });

/** Apify stops a run by itself this long after we stop waiting for it (the `timeout` run option). */
export const RUN_TIMEOUT_MARGIN_SECS = 60;
/** How long an abort may take before the caller moves on (the request is left to finish alone). */
export const ABORT_WAIT_MS = 10_000;
/** How long a run's cost read may take before the run is written at $0, estimated (a delivery waits on it). */
export const COST_READ_WAIT_MS = 10_000;

/** Statuses after which a run does no more work and charges nothing more. */
const OVER = new Set(["SUCCEEDED", "FAILED", "TIMING-OUT", "TIMED-OUT", "ABORTING", "ABORTED"]);

/** True when the run is finished or already stopping. READY, RUNNING and an unknown status are not. */
export function isRunOver(status: string | undefined): boolean {
  return status !== undefined && OVER.has(status);
}

/** `work`, or the signal's reason as soon as the caller gives up (the work itself is not stopped). */
export function untilGivenUp<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export type AbortReason =
  /** The wait ran out with the run unfinished. */
  | "wait_ended"
  /** The caller gave up: its deadline, or a sibling run failing. */
  | "given_up"
  /** The caller gave up before the start answered; the run is aborted as soon as it exists. */
  | "given_up_before_start"
  /** Something threw after the run started (the wait or a read failed). */
  | "error";

/**
 * Abort one run. Never throws and never waits more than ABORT_WAIT_MS: a failed or slow abort is
 * logged, and the caller reports its own failure as it would have. Aborting a run that has already
 * finished does nothing (Apify's documented behaviour), so a stale status costs one request at most.
 */
export async function abortRun(
  client: ApifyClient,
  runId: string,
  { ctx, reason }: { ctx: string; reason: AbortReason },
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = client.run(runId).abort();
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer within ${ABORT_WAIT_MS / 1_000}s`)), ABORT_WAIT_MS);
    });
    const run = await Promise.race([answer, slow]);
    log.info("apify_run_aborted", { ctx, runId, reason, status: run?.status });
  } catch (err) {
    log.warn("apify_run_abort_failed", {
      ctx,
      runId,
      reason,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    clearTimeout(timer);
  }
}

export type StartRunOptions = {
  /** Apify's own run timeout in seconds: the run stops itself then, whatever happens here. */
  timeoutSecs: number;
  /** Names the pull in logs. */
  ctx: string;
  /** Fires when the caller gives up. */
  signal?: AbortSignal;
};

/**
 * Start a run. A run the platform refuses to start (the usage cap) throws a typed ApifyRunError and
 * leaves nothing to abort. If the caller gives up before the start answers, this throws the signal's
 * reason at once and aborts the run as soon as Apify reports it.
 */
export async function startRun(
  client: ApifyClient,
  actorId: string,
  input: Record<string, unknown>,
  { timeoutSecs, ctx, signal }: StartRunOptions,
): Promise<ActorRun> {
  if (signal?.aborted) throw signal.reason;
  const starting = client.actor(actorId).start(input, { timeout: timeoutSecs });
  try {
    return await untilGivenUp(starting, signal);
  } catch (cause) {
    if (signal?.aborted) {
      starting.then(
        (run) => abortRun(client, run.id, { ctx, reason: "given_up_before_start" }),
        () => {}, // never started: nothing to abort
      );
      throw signal.reason;
    }
    throw asApifyRunError(cause);
  }
}

/** `.call()` streams the run's log into ours; kept, best effort: a log that fails never fails a run. */
async function openStreamedLog(runClient: RunClient): Promise<StreamedLog | undefined> {
  try {
    const streamed = await runClient.getStreamedLog();
    streamed?.start();
    return streamed;
  } catch {
    return undefined;
  }
}

export type RunActorOptions = {
  /** How long to wait for the run to finish: the old `.call({ waitSecs })`. */
  waitSecs: number;
  /** Names the pull in logs. */
  ctx: string;
  /** Fires when the caller gives up (its deadline, a sibling run failing): the run is aborted. */
  signal?: AbortSignal;
};

/**
 * Write a finished (or aborted) run's cost to the usage ledger. Apify keeps its own total per run
 * (`usageTotalUsd`); a run that reports none, or whose read fails or takes longer than
 * COST_READ_WAIT_MS, is written at $0 marked `estimated`, so the report can say how often that
 * happens. Best effort: never throws, never delays the caller (kept alive past the response), and
 * tracked, insert included, so a delivery waits for the row to be stored; the read never holds it
 * past COST_READ_WAIT_MS.
 */
export function recordRunCost(client: ApifyClient, runId: string, actorId: string): void {
  const write = (async () => {
    let usd: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const slow = new Promise<never>((_, reject) => {
        const why = new Error(`no answer within ${COST_READ_WAIT_MS / 1_000}s`);
        timer = setTimeout(() => reject(why), COST_READ_WAIT_MS);
      });
      usd = (await Promise.race([client.run(runId).get(), slow]))?.usageTotalUsd;
    } catch (err) {
      log.warn("apify_run_cost_read_failed", {
        runId,
        ctx: actorId,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      clearTimeout(timer);
    }
    await recordCost({
      provider: "apify",
      model: actorId,
      providerRef: runId,
      usd: typeof usd === "number" ? usd : 0,
      estimated: typeof usd !== "number",
    });
  })();
  trackUsageWrite(write);
  keepAlive(write);
}

/**
 * What `.call(input, { waitSecs })` did — start, stream the log, wait up to `waitSecs`, resolve with
 * the run in whatever state it is then — except that a run still unfinished when this returns or
 * throws is aborted first. The returned run is the one the wait saw (a run aborted because the wait
 * ran out still reads RUNNING), so every caller's classification is unchanged; its dataset keeps what
 * the run wrote before the abort.
 *
 * Throws a typed ApifyRunError for a refusal or a failed wait, and the signal's reason when the
 * caller gave up.
 */
export async function runActor(
  client: ApifyClient,
  actorId: string,
  input: Record<string, unknown>,
  { waitSecs, ctx, signal }: RunActorOptions,
): Promise<ActorRun> {
  const started = await startRun(client, actorId, input, {
    timeoutSecs: waitSecs + RUN_TIMEOUT_MARGIN_SECS,
    ctx,
    signal,
  });
  const runClient = client.run(started.id);
  const logging = openStreamedLog(runClient);
  let last: ActorRun = started;
  let reason: AbortReason = "error";
  try {
    last = await untilGivenUp(runClient.waitForFinish({ waitSecs }), signal);
    reason = "wait_ended";
    return last;
  } catch (cause) {
    if (signal?.aborted) {
      reason = "given_up";
      throw signal.reason;
    }
    throw asApifyRunError(cause);
  } finally {
    if (!isRunOver(last.status)) await abortRun(client, started.id, { ctx, reason });
    recordRunCost(client, started.id, actorId);
    // Never awaited: `stop()` waits for the log's next line, which a stalled run never writes.
    void logging.then((streamed) => streamed?.stop()).catch(() => {});
  }
}
