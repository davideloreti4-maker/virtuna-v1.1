/**
 * readAccountStats: the figures Home's stats line shows for the creator's current account (plan
 * 2026-12-11-home-stats-line, Task A1). The account is `resolveCurrentAccount`'s: the one the last-picked
 * audience was built from, else the primary (a target audience, General, no pick).
 *
 *   followers   the newest `account_snapshots.follower_count` (YouTube calls them subscribers; the view says so)
 *   avgViews    the mean views of the account's last 12 posts with views (`account_posts.views > 0`)
 *   engagement  over those posts, (likes + comments + shares) / views, as a share (0.048 is 4.8%), totals over
 *               totals so a post seen by few does not swing it; Instagram stores no shares (null), counted as 0
 *
 * A figure the data cannot give is null and the view leaves it out (no post with views: no avg views and no
 * engagement). No account, or an account with no snapshot yet: null, and Home shows no line.
 *
 * `stale`: the newest snapshot is surely more than a day old. A snapshot has a date, not a time (one row per
 * account per UTC day), so it was taken some time on that day: older than yesterday is surely past 24 hours.
 * Part A computes it and nothing reads it yet (the background refresh is Part B).
 *
 * Never throws: any failed or thrown read is null (no account, no snapshot) or a null figure (the posts).
 *
 * Security (CR-01): `userId` is the server-resolved session user, never a request value. Row-level security
 * scopes both tables to their owner, the account comes from the caller's own list, and the posts read filters
 * by `user_id` by hand as well.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { getAccountSnapshots } from "@/lib/account-metrics/account-metrics-repo";
import type { Platform } from "@/lib/connected-accounts/connected-accounts-repo";

import { resolveCurrentAccount } from "./current-account";

/** How many of the account's newest posts with views the averages are over. */
export const STATS_POSTS = 12;

export interface AccountStats {
  accountId: string;
  platform: Platform;
  /** No leading "@", lower case (as stored). */
  handle: string;
  /** The newest snapshot's follower (YouTube: subscriber) count. */
  followers: number;
  /** Mean views over the last `STATS_POSTS` posts with views; null when there is none. */
  avgViews: number | null;
  /** (likes + comments + shares) / views over the same posts, as a share (0.048 = 4.8%); null when none. */
  engagement: number | null;
  /** The newest snapshot's day, "YYYY-MM-DD". */
  countedOn: string;
  /** The newest snapshot is older than yesterday (UTC). Unused in Part A. */
  stale: boolean;
}

/** One post's numbers, as the averages read them. */
export interface PostNumbers {
  views: number;
  likes: number;
  comments: number;
  /** Null on Instagram (it publishes none). */
  shares: number | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedClient = { from: (t: string) => any };

const DAY_MS = 86_400_000;

const count = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Avg views and engagement over posts (numbers already read by `count`); posts without views are not counted. */
export function postFigures(posts: readonly PostNumbers[]): { avgViews: number | null; engagement: number | null } {
  const seen = posts.filter((p) => p.views > 0);
  if (seen.length === 0) return { avgViews: null, engagement: null };
  const views = seen.reduce((sum, p) => sum + p.views, 0);
  const interactions = seen.reduce((sum, p) => sum + p.likes + p.comments + (p.shares ?? 0), 0);
  return { avgViews: Math.round(views / seen.length), engagement: interactions / views };
}

/** A snapshot day ("YYYY-MM-DD") is stale at `now` when it is older than yesterday (UTC); unreadable is stale. */
export function isStale(countedOn: string, now: Date): boolean {
  const day = Date.parse(`${countedOn}T00:00:00Z`);
  if (!Number.isFinite(day)) return true;
  // The day ended at day + 24h; more than 24h after that, the snapshot is surely over a day old.
  return now.getTime() - (day + DAY_MS) > DAY_MS;
}

/** The account's newest `STATS_POSTS` posts with views, newest first; [] on any failure. */
async function recentPosts(supabase: SupabaseClient, accountId: string, userId: string): Promise<PostNumbers[]> {
  try {
    const { data, error } = await (supabase as unknown as UntypedClient)
      .from("account_posts")
      .select("views, likes, comments, shares, posted_at")
      .eq("account_id", accountId)
      .eq("user_id", userId)
      .gt("views", 0)
      .order("posted_at", { ascending: false, nullsFirst: false })
      .limit(STATS_POSTS);
    if (error || !Array.isArray(data)) return [];
    return (data as Record<string, unknown>[]).map((r) => ({
      views: count(r.views),
      likes: count(r.likes),
      comments: count(r.comments),
      shares: r.shares == null ? null : count(r.shares),
    }));
  } catch {
    return [];
  }
}

/**
 * The stats line's figures for the creator's current account, or null (no account, no snapshot, any failure).
 *
 * @param supabase RLS-scoped session client.
 * @param userId   the server-resolved session user id (never from the request).
 * @param now      the clock `stale` is read against.
 */
export async function readAccountStats(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<AccountStats | null> {
  try {
    const account = await resolveCurrentAccount(supabase, userId);
    if (!account) return null;

    // Both reads start at once: neither depends on the other.
    const [snapshots, posts] = await Promise.all([
      getAccountSnapshots(supabase, account.id, 1),
      recentPosts(supabase, account.id, userId),
    ]);
    const newest = snapshots[0];
    if (!newest || !Number.isFinite(newest.follower_count)) return null;

    return {
      accountId: account.id,
      platform: account.platform,
      handle: account.handle,
      followers: newest.follower_count,
      ...postFigures(posts),
      countedOn: newest.snapshot_date,
      stale: isStale(newest.snapshot_date, now),
    };
  } catch {
    return null;
  }
}
