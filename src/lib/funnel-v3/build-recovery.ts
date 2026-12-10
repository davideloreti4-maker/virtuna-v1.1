/**
 * build-recovery.ts — the 15-minute cron's part in the build (spec part 2, "Recovered by part 1's 15-minute cron"):
 * a running build whose heartbeat is older than 6 minutes is taken back (queued once more while an attempt is
 * left, else failed: `recover_stale_audience_builds`), and a queued build nobody started within 2 minutes of its
 * last queue is started (`kickBuild`). Re-queued rows are started in the same run.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { kickBuild } from "./build-queue";
import { BUILD_QUEUED_GRACE_MS, BUILD_STALE_MS, type AudienceBuildRow } from "./builds";
import type { CronJob } from "./cron-jobs";
import { readLead } from "./lead";
import { recordStep } from "./server-steps";

/** Starts per run (each a short request to the runner, all in flight together). */
const BATCH = 10;

export const buildRecoveryJob: CronJob = {
  name: "build_recovery",
  async run(db: SupabaseClient, now: Date): Promise<number> {
    const { data, error } = await db.rpc("recover_stale_audience_builds", {
      p_stale_before: new Date(now.getTime() - BUILD_STALE_MS).toISOString(),
    });
    if (error) throw new Error(`recover_stale_audience_builds: ${error.message}`);
    const recovered = (data ?? []) as AudienceBuildRow[];

    const toStart = new Set<string>();
    for (const b of recovered) {
      if (b.status === "queued") {
        toStart.add(b.id);
        continue;
      }
      const lead = await readLead(db, b.user_id).catch(() => null);
      await recordStep(db, b.user_id, lead?.funnel_session_id ?? null, "build_failed", { kind: b.kind, reason: "stalled" });
    }

    const { data: queued, error: queuedError } = await db
      .from("audience_builds")
      .select("id")
      .eq("status", "queued")
      .lt("heartbeat_at", new Date(now.getTime() - BUILD_QUEUED_GRACE_MS).toISOString())
      .order("heartbeat_at", { ascending: true })
      .limit(BATCH);
    if (queuedError) throw new Error(`audience_builds queued read failed: ${queuedError.message}`);
    for (const q of (queued ?? []) as Array<{ id: string }>) toStart.add(q.id);

    // Together, not one after another: each kick waits up to KICK_TIMEOUT_MS for the runner, and the ready mails run
    // after this job inside the same 60 s.
    const kicks = await Promise.allSettled([...toStart].slice(0, BATCH).map((id) => kickBuild(id)));
    const started = kicks.filter((k) => k.status === "fulfilled" && k.value).length;
    return started + recovered.filter((b) => b.status === "failed").length;
  },
};
