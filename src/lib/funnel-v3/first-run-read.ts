/**
 * first-run-read.ts — what Home's first run shows (spec part 2, "Home reads GET /api/funnel/first-run"): one read of
 * the lead, the plan, the build and the first Test. Server only, on the service client, every query scoped to the
 * session's user by hand. A read error throws (the route answers 503).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { getLatestPost, type LatestPost } from "@/lib/account-metrics/latest-post";
import { payingRow } from "@/lib/billing/free-build";
import { audienceOf } from "@/lib/result/curve";
import { headlineOf } from "@/lib/result/headline";
import type { ResultRow } from "@/lib/result/types";
import { verdictOf } from "@/lib/result/verdict";

import { kickBuildLater, queueBuildFromLead } from "./build-queue";
import type { AudienceBuildRow } from "./builds";
import type { FirstRunBuild, FirstRunRead, FirstRunTest } from "./first-run-types";
import { readLead, type FunnelLeadRow } from "./lead";

export const FIRST_RUN_DAYS = 3;
/** The first Test's run, unfinished this long after its start, is reported failed (Try again starts it anew). */
export const FIRST_TEST_GIVE_UP_MS = 10 * 60_000;
/** The start is the server's clock, the run's `created_at` the database's. */
const CLOCK_SLACK_MS = 30_000;
const DAY_MS = 86_400_000;

export interface ReadUser {
  id: string;
  is_anonymous?: boolean;
  email?: string | null;
  new_email?: string | null;
  email_confirmed_at?: string | null;
}

interface RunRow {
  id: string;
  created_at: string | null;
  heatmap: unknown;
  overall_score: number | string | null;
  engine_version: string | null;
  input_mode: string | null;
}

export async function hasPlan(db: SupabaseClient, userId: string, now: Date): Promise<boolean> {
  const { data, error } = await db.from("user_subscriptions").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`user_subscriptions read failed: ${error.message}`);
  return payingRow(data as Record<string, unknown> | null, now);
}

export async function buildRow(db: SupabaseClient, userId: string, id: string): Promise<AudienceBuildRow | null> {
  const { data, error } = await db.from("audience_builds").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`audience_builds read failed: ${error.message}`);
  return (data as AudienceBuildRow | null) ?? null;
}

function buildOf(r: AudienceBuildRow, latest: LatestPost | null): FirstRunBuild {
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    step: r.step,
    videosRead: r.videos_read,
    avatarUrl: r.avatar_url,
    displayName: r.display_name,
    coverUrl: latest?.coverUrl ?? r.latest_cover_url,
    audienceId: r.audience_id,
    handle: r.handle,
    retrying: (r.status === "queued" || r.status === "running") && r.attempts >= 1 && r.error !== null,
  };
}

async function firstRunOf(db: SupabaseClient, userId: string, lead: FunnelLeadRow): Promise<RunRow | null> {
  const base = db
    .from("analysis_results")
    .select("id, created_at, heatmap, overall_score, engine_version, input_mode")
    .eq("user_id", userId)
    .is("deleted_at", null);
  const query = lead.first_result_id
    ? base.eq("id", lead.first_result_id).limit(1)
    : base
        .gte("created_at", new Date(Date.parse(lead.first_test_started_at!) - CLOCK_SLACK_MS).toISOString())
        .order("created_at", { ascending: true })
        .limit(1);
  const { data, error } = await query;
  if (error) throw new Error(`analysis_results read failed: ${error.message}`);
  return ((data ?? []) as RunRow[])[0] ?? null;
}

/** The result page's sentence and number for a written run; nulls when it holds no audience the page can draw. */
function resultOf(run: RunRow): { headline: string | null; completion: number | null } {
  try {
    const audience = audienceOf({ id: run.id, heatmap: run.heatmap as ResultRow["heatmap"] });
    return audience ? { headline: verdictOf(audience).sentence, completion: headlineOf(audience).value } : { headline: null, completion: null };
  } catch {
    return { headline: null, completion: null };
  }
}

async function testOf(
  db: SupabaseClient,
  userId: string,
  lead: FunnelLeadRow,
  row: AudienceBuildRow | null,
  latest: LatestPost | null,
  now: Date,
): Promise<FirstRunTest> {
  const t: FirstRunTest = { status: "waiting", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null };
  if (row?.status !== "done") return t;
  if (!lead.first_test_started_at) return { ...t, status: "ready" };

  const run = await firstRunOf(db, userId, lead);
  const startedAgo = now.getTime() - Date.parse(lead.first_test_started_at);
  if (!run) return { ...t, status: startedAgo > FIRST_TEST_GIVE_UP_MS ? "failed" : "running" };

  const subject = run.input_mode === "video_url" || run.input_mode === "tiktok_url" ? "latest" : "upload";
  const got = subject === "latest" && latest ? { views: latest.views, postedAt: latest.postedAt } : { views: null, postedAt: null };
  if (run.overall_score == null && run.engine_version === "pending") {
    const age = run.created_at ? now.getTime() - Date.parse(run.created_at) : startedAgo;
    return { ...t, ...got, subject, resultId: run.id, status: age > FIRST_TEST_GIVE_UP_MS ? "failed" : "running" };
  }
  if (lead.first_result_id !== run.id) {
    const { error } = await db.from("funnel_leads").update({ first_result_id: run.id, updated_at: now.toISOString() }).eq("user_id", userId);
    if (error) throw new Error(`funnel_leads first_result_id write failed: ${error.message}`);
  }
  return { ...t, ...got, subject, resultId: run.id, status: "done", ...resultOf(run) };
}

export async function readFirstRun(
  db: SupabaseClient,
  user: ReadUser,
  now: Date,
  opts: { paidReturn?: boolean } = {},
): Promise<FirstRunRead> {
  const lead = await readLead(db, user.id);
  if (!lead) return { userId: user.id, firstRun: null, confirm: null };

  // Every read of a lead: Home was seen now (the ready mail's rule, `pick_ready_mails`).
  const { error: seenError } = await db.from("funnel_leads").update({ last_seen_at: now.toISOString() }).eq("user_id", user.id);
  if (seenError) throw new Error(`funnel_leads last_seen_at write failed: ${seenError.message}`);

  const plan = await hasPlan(db, user.id, now);
  const paid = plan || lead.paid_at !== null;
  const confirmed = user.is_anonymous !== true && Boolean(user.email) && Boolean(user.email_confirmed_at);
  // The 3 days run from paying (`paid_at`, else the lead's start for a plan without a stamp); a lead that has not paid
  // yet (one back from paying before the webhook, maybe days after it started) has not begun them.
  const since = lead.paid_at ?? (paid ? lead.created_at : null);
  const over =
    lead.first_result_seen_at !== null || (since !== null && now.getTime() - Date.parse(since) > FIRST_RUN_DAYS * DAY_MS);
  if (over) {
    return { userId: user.id, firstRun: null, confirm: paid && !confirmed && lead.email ? { email: lead.email } : null };
  }
  if (!paid && opts.paidReturn !== true) return { userId: user.id, firstRun: null, confirm: null };

  let row = lead.build_id ? await buildRow(db, user.id, lead.build_id) : null;
  if (!row && paid) {
    // The webhook's queue missed (or came first and failed): Home queues it.
    row = await queueBuildFromLead(db, lead, now);
    if (row) kickBuildLater(row.id);
  }
  // The account the build read (the lead's @ may have moved on since).
  const latest =
    row?.status === "done" && row.kind === "account" && row.platform !== "custom" ? await getLatestPost(db, user.id, row.platform) : null;

  return {
    userId: user.id,
    confirm: null,
    firstRun: {
      plan,
      goal: lead.goal ?? "grow",
      platform: lead.platform,
      handle: lead.handle,
      noAccount: lead.no_account,
      build: row ? buildOf(row, latest) : null,
      test: await testOf(db, user.id, lead, row, latest, now),
      email: { address: lead.email, confirmed, pending: Boolean(user.new_email) },
    },
  };
}
