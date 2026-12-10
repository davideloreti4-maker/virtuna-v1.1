/**
 * first-run-actions.ts — the browser's writes during the first run (POST /api/funnel/first-run): the first Test's
 * start, its failure, the result opened, and the three ways to (re)build: a niche (no account), another @ ("Use a
 * different @" / "Add your account instead"), Try again after our failure. Server only, service client, the session's
 * user. A build is queued only for a paying buyer, at most FIRST_RUN_BUILD_CAP per buyer (each is a paid scrape).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { readHandle } from "@/lib/funnel-next/handle";
import { cleanNiche } from "@/lib/onboarding/answers";

import { kickBuildLater, queueBuild, type QueueInput } from "./build-queue";
import { buildRow, hasPlan } from "./first-run-read";
import type { FirstRunAction } from "./first-run-types";
import { readLead } from "./lead";

export const FIRST_RUN_BUILD_CAP = 4;

export function parseFirstRunAction(body: unknown): FirstRunAction | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case "test_started":
    case "test_failed":
    case "result_seen":
    case "retry":
      return { action: b.action };
    case "niche": {
      const description = typeof b.description === "string" ? cleanNiche(b.description) : null;
      return description ? { action: "niche", description } : null;
    }
    case "account": {
      const picked = b.platform === "tiktok" || b.platform === "instagram" ? b.platform : null;
      if (!picked || typeof b.handle !== "string") return null;
      const read = readHandle(b.handle, picked);
      return read ? { action: "account", platform: read.platform, handle: read.handle } : null;
    }
    default:
      return null;
  }
}

export async function applyFirstRunAction(
  db: SupabaseClient,
  userId: string,
  a: FirstRunAction,
  now: Date,
): Promise<{ status: 202 | 204 | 404 | 409 | 429; buildId?: string; error?: string }> {
  const lead = await readLead(db, userId);
  if (!lead) return { status: 404, error: "no_lead" };
  const at = now.toISOString();
  const update = async (patch: Record<string, unknown>) => {
    const { error } = await db.from("funnel_leads").update({ ...patch, updated_at: at }).eq("user_id", userId);
    if (error) throw new Error(`funnel_leads write failed: ${error.message}`);
  };

  if (a.action === "test_started") {
    await update({ first_test_started_at: at, first_result_id: null });
    return { status: 204 };
  }
  if (a.action === "test_failed") {
    await update({ first_test_started_at: null });
    return { status: 204 };
  }
  if (a.action === "result_seen") {
    if (!lead.first_result_seen_at) await update({ first_result_seen_at: at });
    return { status: 204 };
  }

  const paid = lead.paid_at !== null || (await hasPlan(db, userId, now));
  if (!paid) return { status: 409, error: "no_plan" };
  const { count, error: countError } = await db.from("audience_builds").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (countError) throw new Error(`audience_builds count failed: ${countError.message}`);
  if ((count ?? 0) >= FIRST_RUN_BUILD_CAP) return { status: 429, error: "too_many_builds" };

  const goal = lead.goal ?? "grow";
  let input: QueueInput;
  if (a.action === "niche") {
    await update({ no_account: true });
    input = { userId, goal, kind: "described", description: a.description };
  } else if (a.action === "account") {
    await update({ no_account: false, platform: a.platform, handle: a.handle });
    input = { userId, goal, kind: "account", platform: a.platform, handle: a.handle };
  } else {
    const last = lead.build_id ? await buildRow(db, userId, lead.build_id) : null;
    if (last?.status !== "failed") return { status: 409, error: "nothing_to_retry" };
    input =
      last.kind === "account" && last.handle && last.platform !== "custom"
        ? { userId, goal: last.goal, kind: "account", platform: last.platform, handle: last.handle }
        : { userId, goal: last.goal, kind: "described", description: last.description ?? "" };
  }
  const build = await queueBuild(db, input, now);
  kickBuildLater(build.id);
  return { status: 202, buildId: build.id };
}
