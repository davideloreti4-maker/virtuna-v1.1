/**
 * POST /api/connected-accounts/connect — the decoupled "connect an account" action.
 *
 * Connecting is no longer a side-effect of calibrating an audience: this route takes a
 * (platform, handle), scrapes the public profile, resolves-or-creates the first-class
 * `connected_accounts` row, and seeds its first `account_snapshots` point so the "Your
 * account" analytics tab shows real point-in-time numbers immediately. The daily
 * refresh-account-snapshots cron then accumulates the trend from there.
 *
 * TikTok-only today (the Apify provider is a TikTok scraper; the platform enum carries
 * instagram/youtube for the OAuth future). Plain JSON (not SSE) — a single profile scrape
 * is short; the UI shows a spinner.
 *
 * Security spine mirrors /api/audiences/calibrate (STRIDE T-07-01 – T-07-04):
 *  - Auth-first: getUser() before any DB read / scrape (CR-01 / T-07-03)
 *  - Zod validates { platform, handle } (T-07-01); sanitizeText on handle (T-07-04)
 *  - user_id from session only (T-07-03); the repo re-enforces RLS
 *  - Generic error copy; never echo raw user input into errors (T-07-04)
 *  - maxDuration=300 for scrape latency headroom
 */

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ApifyScrapingProvider, apifyFailureKind } from "@/lib/scraping/apify-provider";
import { upsertAccountSnapshot } from "@/lib/account-metrics/account-metrics-repo";
import { getOrCreateConnectedAccount } from "@/lib/connected-accounts/connected-accounts-repo";
import { persistAccountAvatar } from "@/lib/connected-accounts/account-media";
import { createServiceClient } from "@/lib/supabase/service";

// A single profile scrape is usually quick, but allow headroom (Apify cold starts).
export const maxDuration = 300;

function sanitizeText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\x00-\x1F\x7F]/g, "").trim();
}

/** The account is not there (or is private): the one failure that is about the handle. */
const CHECK_THE_HANDLE = "We couldn't read that account. Check the handle and try again.";
/**
 * Everything else — the usage cap, a failed run, a run that did not finish in time, or a failure
 * nobody classified. Ours, so it says so and asks for nothing but a retry. "Nothing was charged"
 * is true: connecting an account costs no credits on any path.
 */
const OUR_SIDE =
  "We couldn't load that account right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";

const ConnectSchema = z.object({
  // All three platforms capture via Apify now (IG/YT are profile-only → analytics; audience
  // calibration stays TikTok-only, gated in the dialog).
  platform: z.enum(["tiktok", "instagram", "youtube"]),
  handle: z.string().min(1).max(50).transform(sanitizeText),
});

export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();

  // ── (1) Auth gate ──────────────────────────────────────────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // ── (2) Parse + validate body ───────────────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = ConnectSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_connect_input" }, { status: 400 });
  }
  const { platform, handle } = parsed.data;

  // ── (3) Scrape the public profile ────────────────────────────────────────────
  // Connect only needs the PROFILE (follower/like/post counts for the analytics seed) —
  // NOT the video bundle that calibration downloads. Each platform has its own light,
  // profile-only scrape; TikTok is unchanged.
  let profile;
  try {
    const provider = new ApifyScrapingProvider();
    profile =
      platform === "instagram"
        ? await provider.scrapeInstagramProfile(handle)
        : platform === "youtube"
          ? await provider.scrapeYouTubeChannel(handle)
          : await provider.scrapeProfile(handle);
  } catch (err) {
    // Only a pull that FINISHED and found nothing may send the creator back to the handle.
    return Response.json(
      { error: apifyFailureKind(err) === "not_found_or_private" ? CHECK_THE_HANDLE : OUR_SIDE },
      { status: 502 },
    );
  }

  if (!profile || !profile.handle) {
    return Response.json({ error: CHECK_THE_HANDLE }, { status: 502 });
  }

  // ── (4) Resolve-or-create the connected account ──────────────────────────────
  const account = await getOrCreateConnectedAccount(supabase, {
    userId: user.id,
    platform,
    handle: profile.handle || handle,
    displayName: profile.displayName || profile.handle || handle,
  });
  if (!account) {
    return Response.json(
      { error: "Couldn't connect that account. Try again." },
      { status: 500 },
    );
  }

  // ── (4b) Keep the profile picture (best-effort) ──────────────────────────────
  // The scraped avatar is a signed CDN URL that expires within days: rehost it into our
  // `avatars` bucket (service client — storage policies refuse the session client there) and
  // store only OUR URL. The row write itself stays on the session client (RLS-scoped).
  let avatarUrl = account.avatar_url;
  try {
    avatarUrl =
      (await persistAccountAvatar(createServiceClient(), account, profile.avatarUrl, supabase)) ??
      account.avatar_url;
  } catch {
    /* avatar is best-effort — the account is connected regardless */
  }

  // ── (5) Seed the first snapshot (best-effort — the row already exists) ────────
  try {
    await upsertAccountSnapshot(supabase, {
      accountId: account.id,
      userId: user.id,
      platform: account.platform,
      handle: account.handle,
      followerCount: profile.followerCount,
      followingCount: profile.followingCount ?? null,
      heartCount: profile.heartCount,
      videoCount: profile.videoCount,
      // YouTube seeds its lifetime channel views day one (→ the Views tile); TikTok/IG have
      // no profile-level view total here (TikTok's is the cron's windowed sum) → null.
      recentViews: profile.viewCount ?? null,
    });
  } catch {
    /* snapshot seed is best-effort — the account is connected regardless */
  }

  return Response.json({
    account: { ...account, avatar_url: avatarUrl },
    reveal: {
      profile: {
        platform: account.platform,
        handle: profile.handle,
        displayName: profile.displayName,
        avatarUrl: avatarUrl ?? profile.avatarUrl, // ours when the rehost landed
        verified: profile.verified,
        followerCount: profile.followerCount,
        heartCount: profile.heartCount,
        videoCount: profile.videoCount,
        viewCount: profile.viewCount ?? null,
      },
    },
  });
}
