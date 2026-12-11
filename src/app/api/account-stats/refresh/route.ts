/**
 * POST /api/account-stats/refresh — read the signed-in creator's CURRENT account again when Home's figures are stale
 * (plan 2026-12-11-home-stats-line, Task B2), at most once a day per account. Home calls it in the background once a
 * session per account; nothing on screen waits for it.
 *
 *   204                                        no connected account
 *   200 { refreshed: false, reason: "fresh" }  the newest snapshot is today's (UTC), or the account was read in the last 24 h
 *   200 { refreshed: false, reason: "failed" } the scrape (or the snapshot write) failed: logged, never a 5xx to the page
 *   200 { refreshed: true, stats }             today's snapshot written; `stats` as GET /api/account-stats returns them
 *   401 { error: "unauthorized" } · 415 / 403 (csrfGuard) · 500 { error: "server_error" } (before any scrape)
 *
 * What it does, as the connect route does it: ONE light profile scrape for the account's platform (TikTok
 * `scrapeProfile`, Instagram `scrapeInstagramProfile`, YouTube `scrapeYouTubeChannel`; no video scrape, so avg views
 * and engagement keep the stored posts), today's `upsertAccountSnapshot`, the picture rehosted only when the account
 * has none (`persistAccountAvatar`), then `touchAccountSynced` (as the cron does) once the snapshot is there.
 *
 * Security: auth first, then the CSRF guard (it spends a scrape). The session user is the only input: the body is
 * never read, and the account is `resolveCurrentAccount`'s, from the caller's own list (RLS-scoped session client), so
 * no other creator's account can be named or touched.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { getAccountSnapshots, upsertAccountSnapshot } from "@/lib/account-metrics/account-metrics-repo";
import { persistAccountAvatar } from "@/lib/connected-accounts/account-media";
import { touchAccountSynced } from "@/lib/connected-accounts/connected-accounts-repo";
import { readAccountStats } from "@/lib/current-audience/account-stats";
import { resolveCurrentAccount, type CurrentAccount } from "@/lib/current-audience/current-account";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createLogger } from "@/lib/logger";
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import type { ProfileData } from "@/lib/scraping/types";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

// A single profile scrape is usually quick, but allow headroom (Apify cold starts), as the connect route does.
export const maxDuration = 300;

const log = createLogger({ module: "account-stats.refresh" });
const NO_STORE = { "Cache-Control": "no-store" };
const DAY_MS = 86_400_000;

const answer = (body: unknown) => Response.json(body, { headers: NO_STORE });

/** The UTC day of `now`, as a snapshot is dated ("YYYY-MM-DD"). */
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

/** Read in the last 24 hours. */
function syncedWithinDay(lastSyncedAt: string | null, now: Date): boolean {
  const at = lastSyncedAt ? Date.parse(lastSyncedAt) : Number.NaN;
  return Number.isFinite(at) && now.getTime() - at < DAY_MS;
}

/** The platform's light, profile-only scrape (the connect route's calls). */
function scrapeProfileOf(account: CurrentAccount): Promise<ProfileData> {
  const provider = new ApifyScrapingProvider();
  if (account.platform === "instagram") return provider.scrapeInstagramProfile(account.handle);
  if (account.platform === "youtube") return provider.scrapeYouTubeChannel(account.handle);
  return provider.scrapeProfile(account.handle);
}

/**
 * Read the account again and write today's snapshot (the picture too, when it has none). True when today's snapshot is
 * there after; false on any failure, logged. Never throws.
 */
async function readAgain(supabase: SupabaseClient, userId: string, account: CurrentAccount): Promise<boolean> {
  try {
    const profile = await scrapeProfileOf(account);
    if (!profile?.handle) throw new Error("the scrape found no profile");

    // The picture, only when the account has none: rehosted with the service client (the `avatars` bucket refuses the
    // session client), the row written with the session client (RLS). Best-effort, as on connect.
    if (!account.avatar) {
      try {
        await persistAccountAvatar(createServiceClient(), account, profile.avatarUrl, supabase);
      } catch {
        /* the figures matter more than the picture */
      }
    }

    // Today's snapshot, as the connect route writes it.
    await upsertAccountSnapshot(supabase, {
      accountId: account.id,
      userId,
      platform: account.platform,
      handle: account.handle,
      followerCount: profile.followerCount,
      followingCount: profile.followingCount ?? null,
      heartCount: profile.heartCount,
      videoCount: profile.videoCount,
      recentViews: profile.viewCount ?? null,
    });
    // The write answers its errors rather than throwing: today's snapshot must be there to count as refreshed.
    const [written] = await getAccountSnapshots(supabase, account.id, 1);
    if (written?.snapshot_date !== dayOf(new Date())) throw new Error("today's snapshot was not written");
    return true;
  } catch (err) {
    log.warn("account refresh failed", {
      accountId: account.id,
      platform: account.platform,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
    const guard = csrfGuard(request);
    if (guard) return guard;

    const account = await resolveCurrentAccount(supabase, user.id);
    if (!account) return new Response(null, { status: 204, headers: NO_STORE });

    // At most once a day: today's snapshot is there, or the account was read in the last 24 hours.
    const now = new Date();
    const [newest] = await getAccountSnapshots(supabase, account.id, 1);
    if (newest?.snapshot_date === dayOf(now) || syncedWithinDay(account.lastSyncedAt, now)) {
      return answer({ refreshed: false, reason: "fresh" });
    }

    if (!(await readAgain(supabase, user.id, account))) return answer({ refreshed: false, reason: "failed" });

    // Record the read (the once-a-day rule, the switcher's "updated"). Non-fatal: the snapshot already landed.
    try {
      await touchAccountSynced(supabase, account.id);
    } catch {
      /* today's snapshot already keeps a second read away until tomorrow */
    }
    return answer({ refreshed: true, stats: await readAccountStats(supabase, user.id) });
  } catch (err) {
    log.error("refresh failed", { error: err instanceof Error ? err.message : String(err) });
    return Response.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
