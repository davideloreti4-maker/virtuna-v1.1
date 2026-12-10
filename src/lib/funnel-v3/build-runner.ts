/**
 * build-runner.ts — runs one queued audience build on the server (spec part 2, "The build runs on the server").
 *
 * The claim is one SQL statement (`claim_audience_build`: UPDATE … SET status = 'running' WHERE id = $1 AND status =
 * 'queued' RETURNING), so two callers never run one build twice. The run is `runCalibration` with the service client
 * and the build's own user. Its events become the row's progress, written at most once a second, and a heartbeat
 * every 30 s tells the cron it is alive. Every write after the claim is guarded by `status = 'running'` AND the
 * attempt this run claimed: a build the cron took back (stalled) is left as the cron left it, and so is one the cron
 * took back that a second call has claimed since (running again, one attempt on).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { nameFromDescription } from "@/lib/audience-next/build-request";
import { runCalibration, type CalibrationOutcome, type CalibrationRequest } from "@/lib/audience-next/run-calibration";
import { calibrationVocabulary } from "@/lib/audience/calibration-stages";
import { createLogger } from "@/lib/logger";

import { progressAfter, progressOfRow, progressWriter, type BuildProgress } from "./build-progress";
import { BUILD_MAX_ATTEMPTS, type AudienceBuildRow, type BuildStatus } from "./builds";
import { readLead } from "./lead";
import { sendReadyMails } from "./ready-mail";
import { recordStep } from "./server-steps";

const log = createLogger({ module: "funnel-v3.build-runner" });

export const HEARTBEAT_MS = 30_000;
/**
 * The waits before each try of a `done` build's final write. The audience is saved and paid for by then: a write
 * lost here would leave the row `running` for the cron, so it is tried three times before it fails as the others do.
 */
export const DONE_SETTLE_BACKOFF_MS: readonly number[] = [0, 300, 1000];

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** `superseded`: the row stopped being this run's while it worked (the cron's recovery took it back). */
export type RunResult = BuildStatus | "superseded";

export interface RunnerDeps {
  now?: () => Date;
  heartbeatMs?: number;
  /** The waits before each try of the `done` write (at least one entry); `DONE_SETTLE_BACKOFF_MS` by default. */
  settleBackoffMs?: readonly number[];
}

/** The pipeline's request for a build row: an own account (never the niche fallback), or a niche (described). */
export function calibrationRequestOf(row: AudienceBuildRow): CalibrationRequest {
  if (row.kind === "account" && row.handle && (row.platform === "tiktok" || row.platform === "instagram")) {
    return { handle: row.handle, type: "personal", platform: row.platform, goalIntent: row.goal, name: `@${row.handle}`, nicheFallback: false };
  }
  const description = row.description ?? "";
  return { description, type: "target", platform: "custom", goalIntent: row.goal, name: nameFromDescription(description) };
}

export async function claimBuild(db: SupabaseClient, buildId: string): Promise<AudienceBuildRow | null> {
  const { data, error } = await db.rpc("claim_audience_build", { p_id: buildId });
  if (error) throw new Error(`claim_audience_build: ${error.message}`);
  return ((data ?? []) as AudienceBuildRow[])[0] ?? null;
}

/** An update of this run's row only: still `running`, on the attempt this run claimed. */
function updateOwnRow(db: SupabaseClient, row: AudienceBuildRow, patch: Record<string, unknown>) {
  return db.from("audience_builds").update(patch).eq("id", row.id).eq("status", "running").eq("attempts", row.attempts);
}

export async function runClaimedBuild(db: SupabaseClient, row: AudienceBuildRow, deps: RunnerDeps = {}): Promise<RunResult> {
  const clock = deps.now ?? (() => new Date());
  const lead = await readLead(db, row.user_id).catch((e: unknown) => {
    log.warn("lead read failed: the build's steps carry no session", { buildId: row.id, err: errText(e) });
    return null;
  });
  const session = lead?.funnel_session_id ?? null;
  if (row.attempts === 1) await recordStep(db, row.user_id, session, "build_started", { kind: row.kind });

  // The run's own plan: a described build names its steps differently, and an unknown name never lights the ring.
  const { plan } = calibrationVocabulary(row.kind === "account");
  /** A write to this run's row that is logged when it fails, never thrown. */
  const writeQuietly = async (what: string, patch: Record<string, unknown>): Promise<void> => {
    try {
      const { error } = await updateOwnRow(db, row, patch);
      if (error) log.warn(`${what} write failed`, { buildId: row.id, error: error.message });
    } catch (e) {
      log.warn(`${what} write failed`, { buildId: row.id, err: errText(e) });
    }
  };
  let progress: BuildProgress = progressOfRow(row);
  const writer = progressWriter((p) => writeQuietly("progress", { ...p, heartbeat_at: clock().toISOString() }));
  let beating: Promise<void> = Promise.resolve();
  const beat = setInterval(() => {
    beating = writeQuietly("heartbeat", { heartbeat_at: clock().toISOString() });
  }, deps.heartbeatMs ?? HEARTBEAT_MS);
  // The saved audience, on the row the moment the run reports `done`: the run still has its best-effort tail to go
  // (pillars: a model call), and a row stopped there with its audience is finished by the cron, never run again.
  let savingAudience: Promise<void> = Promise.resolve();

  let outcome: CalibrationOutcome;
  try {
    outcome = await runCalibration(db, row.user_id, calibrationRequestOf(row), (e) => {
      progress = progressAfter(progress, e, plan);
      writer.push(progress);
      if (e.event === "done") savingAudience = writeQuietly("audience id", { audience_id: e.data.audience.id });
    });
  } catch (e) {
    log.error("build run threw", { buildId: row.id, err: errText(e) });
    outcome = { kind: "error", retry: true, unreadable: false };
  } finally {
    clearInterval(beat);
    // Nothing of the run may land after its final status: the last progress write, any heartbeat in flight, the
    // audience id.
    await Promise.all([writer.flush(), beating, savingAudience]);
  }
  return finishBuild(db, row, outcome, session, clock(), deps.settleBackoffMs ?? DONE_SETTLE_BACKOFF_MS);
}

async function finishBuild(
  db: SupabaseClient,
  row: AudienceBuildRow,
  outcome: CalibrationOutcome,
  session: string | null,
  now: Date,
  doneBackoffMs: readonly number[],
): Promise<RunResult> {
  const at = now.toISOString();
  /** The last write of this run; false when the row is no longer this run's (taken back meanwhile). */
  const settle = async (patch: Record<string, unknown>): Promise<boolean> => {
    const { data, error } = await updateOwnRow(db, row, { ...patch, heartbeat_at: at }).select("id");
    if (error) throw new Error(`audience_builds settle failed: ${error.message}`);
    if ((data ?? []).length === 0) {
      log.warn("build settled elsewhere (recovered while it ran)", { buildId: row.id });
      return false;
    }
    return true;
  };

  /** `settle` for a `done` build, tried after each wait in `doneBackoffMs`; the last failure is thrown. */
  const settleDone = async (patch: Record<string, unknown>): Promise<boolean> => {
    let failure: unknown;
    for (const [i, wait] of doneBackoffMs.entries()) {
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        return await settle(patch);
      } catch (e) {
        failure = e;
        log.warn("done build's final write failed", { buildId: row.id, try: i + 1, of: doneBackoffMs.length, err: errText(e) });
      }
    }
    log.error("done build left running: the cron finishes it from its audience id", { buildId: row.id });
    throw failure;
  };

  if (outcome.kind === "done") {
    if (!(await settleDone({ status: "done", step: 3, audience_id: outcome.audience.id, finished_at: at, error: null }))) return "superseded";
    // The audience new chats use, as the guided build makes it in the browser (spec deviation 8).
    const { error } = await db
      .from("user_settings")
      .upsert({ user_id: row.user_id, last_audience_id: outcome.audience.id }, { onConflict: "user_id" });
    if (error) log.warn("last audience not set", { buildId: row.id, error: error.message });
    const started = Date.parse(row.started_at ?? row.created_at);
    await recordStep(db, row.user_id, session, "build_ready", {
      kind: row.kind,
      seconds: Number.isFinite(started) ? Math.round((now.getTime() - started) / 1000) : null,
    });
    try {
      await sendReadyMails(db, now, row.user_id);
    } catch (e) {
      log.warn("ready mail not sent now (the cron sends it)", { buildId: row.id, err: errText(e) });
    }
    return "done";
  }

  if (outcome.kind === "thin" || outcome.unreadable) {
    if (!(await settle({ status: "thin", finished_at: at, error: outcome.kind === "thin" ? "thin" : "unreadable" }))) return "superseded";
    await recordStep(db, row.user_id, session, "build_failed", { kind: row.kind, reason: "thin" });
    return "thin";
  }

  // Ours: once more while an attempt is left (the cron starts a queued row after 2 minutes), else failed.
  if (outcome.retry && row.attempts < BUILD_MAX_ATTEMPTS) {
    return (await settle({ status: "queued", error: "ours" })) ? "queued" : "superseded";
  }
  if (!(await settle({ status: "failed", error: "ours", finished_at: at }))) return "superseded";
  await recordStep(db, row.user_id, session, "build_failed", { kind: row.kind, reason: "ours" });
  return "failed";
}

export async function runQueuedBuild(db: SupabaseClient, buildId: string, deps: RunnerDeps = {}): Promise<RunResult | "not_claimed"> {
  const row = await claimBuild(db, buildId);
  if (!row) return "not_claimed";
  return runClaimedBuild(db, row, deps);
}
