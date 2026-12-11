/**
 * build-queue.ts — queueing the buyer's build and asking the runner for it (spec part 2, "Queued … Run by POST
 * /api/builds/run … called right after queueing through after()").
 *
 * Idempotent by the database: the partial unique index (one queued or running build per user) turns a second queue
 * into the existing row. Every queue points `funnel_leads.build_id` at the build Home shows. The runner answers 202
 * once it has claimed the row and runs the build in its own `after()`, so a kick costs the caller one short request.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl } from "@/lib/email/layout";
import { createLogger } from "@/lib/logger";
import { keepAlive } from "@/lib/server/keep-alive";

import { ACTIVE_BUILD_STATUSES, type AudienceBuildRow, type BuildGoal } from "./builds";
import type { FunnelLeadRow } from "./lead";

const log = createLogger({ module: "funnel-v3.build-queue" });

export type QueueInput = { userId: string; goal: BuildGoal } & (
  | { kind: "account"; platform: "tiktok" | "instagram"; handle: string }
  | { kind: "described"; description: string }
);

const UNIQUE_VIOLATION = "23505";

export async function queueBuild(db: SupabaseClient, input: QueueInput, now: Date): Promise<AudienceBuildRow> {
  const at = now.toISOString();
  const row = {
    user_id: input.userId,
    kind: input.kind,
    platform: input.kind === "account" ? input.platform : "custom",
    handle: input.kind === "account" ? input.handle : null,
    description: input.kind === "described" ? input.description : null,
    goal: input.goal,
    status: "queued",
    heartbeat_at: at,
  };
  const { data, error } = await db.from("audience_builds").insert(row).select("*").single();
  let build: AudienceBuildRow;
  if (error) {
    if ((error as { code?: string }).code !== UNIQUE_VIOLATION) throw new Error(`audience_builds insert failed: ${error.message}`);
    // One is already queued or running: that one is the build.
    const { data: active, error: readError } = await db
      .from("audience_builds")
      .select("*")
      .eq("user_id", input.userId)
      .in("status", [...ACTIVE_BUILD_STATUSES])
      .maybeSingle();
    if (readError || !active) throw new Error(`audience_builds active read failed: ${readError?.message ?? "none found"}`);
    build = active as AudienceBuildRow;
  } else {
    build = data as AudienceBuildRow;
  }
  const { error: leadError } = await db.from("funnel_leads").update({ build_id: build.id, updated_at: at }).eq("user_id", input.userId);
  if (leadError) throw new Error(`funnel_leads build_id write failed: ${leadError.message}`);
  return build;
}

/** The lead's own account, with its goal; null when the lead has no account (the niche is asked on Home). */
export async function queueBuildFromLead(db: SupabaseClient, lead: FunnelLeadRow, now: Date): Promise<AudienceBuildRow | null> {
  if (lead.no_account || !lead.handle || !lead.platform) return null;
  return queueBuild(db, { userId: lead.user_id, goal: lead.goal ?? "grow", kind: "account", platform: lead.platform, handle: lead.handle }, now);
}

/** A kick's deadline. The runner answers 202 right after its claim; a runner that has not answered by then (a hang, a
 *  slow cold start) is not waited for: the claim is atomic, so the build is either running or still queued for the
 *  15-minute cron, and the caller (the cron's 60 s, the webhook's `after()`) keeps its time. */
export const KICK_TIMEOUT_MS = 5_000;

/** Asks the runner to claim and run `buildId`. True when it took it (202) within `KICK_TIMEOUT_MS`. Never throws.
 *  409 is another kick holding the build (quiet); any other answer is logged. A redirect is never followed: a
 *  redirected `NEXT_PUBLIC_APP_URL` would turn the POST into a GET (and may drop the Authorization header), so it
 *  fails loudly here instead. */
export async function kickBuild(buildId: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    log.error("build kick skipped: CRON_SECRET not set", { buildId });
    return false;
  }
  try {
    const res = await fetcher(appUrl("/api/builds/run"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ buildId }),
      signal: AbortSignal.timeout(KICK_TIMEOUT_MS),
      redirect: "error",
    });
    if (res.status === 202) return true;
    if (res.status !== 409) log.warn("build kick refused (the cron runs it)", { buildId, status: res.status });
    return false;
  } catch (e) {
    log.warn("build kick failed (the cron runs it)", { buildId, err: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

/** The kick, kept alive past the response (`after()`); the 15-minute cron runs a build no kick reached. */
export function kickBuildLater(buildId: string): void {
  keepAlive(kickBuild(buildId));
}
