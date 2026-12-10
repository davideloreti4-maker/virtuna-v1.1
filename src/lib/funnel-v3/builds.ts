/**
 * builds.ts — the server-run audience build (spec 2026-12-10 part 2, "The build runs on the server"): the
 * `audience_builds` row as the code reads it (migration 20261210160000) and its timing rules.
 */

export type BuildKind = "account" | "described";
export type BuildStatus = "queued" | "running" | "done" | "thin" | "failed";
export type BuildGoal = "grow" | "sell";

export interface AudienceBuildRow {
  id: string;
  user_id: string;
  kind: BuildKind;
  platform: "tiktok" | "instagram" | "custom";
  handle: string | null;
  description: string | null;
  goal: BuildGoal;
  status: BuildStatus;
  /** Steps of the three done: 0 to 3. */
  step: number;
  videos_read: number;
  avatar_url: string | null;
  display_name: string | null;
  latest_cover_url: string | null;
  audience_id: string | null;
  error: string | null;
  attempts: number;
  heartbeat_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

/** A build is run at most twice (the claim counts; the cron and the runner re-queue only below this). */
export const BUILD_MAX_ATTEMPTS = 2;
/** A running build silent this long is stalled (the cron's rule). */
export const BUILD_STALE_MS = 6 * 60_000;
/** A queued build not started this long after its last queue is started by the cron. */
export const BUILD_QUEUED_GRACE_MS = 2 * 60_000;
/** The statuses the one-active-build index covers. */
export const ACTIVE_BUILD_STATUSES: readonly BuildStatus[] = ["queued", "running"];
