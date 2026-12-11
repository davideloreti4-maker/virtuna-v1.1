/**
 * latest-post.ts — the creator's latest post, as a link the funnel can test (spec 2026-12-07 §2-B).
 *
 * The newest `account_posts` row with `is_pinned = false` and a post time, on the user's connected account of the
 * platform: of several accounts of one platform, the one synced last (a build stamps `last_synced_at`), then the
 * newest created; one never synced sorts last. Pinned posts stay on top of a profile whatever their age, so they
 * are never "latest". RLS scopes both reads to the caller; `user_id` is filtered too, so a service client could not
 * cross users either. A database error throws (the route answers 500); nothing to test is null (404).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { VideoPlatform } from "@/lib/platform/video-link";
import { postHref } from "@/lib/posted/posted";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedClient = { from: (t: string) => any };

export interface LatestPost {
  url: string;
  coverUrl: string | null;
  postedAt: string;
  /** Its views as the last read stored them (0 when unknown). */
  views: number;
}

/** An Instagram shortcode, as `account_posts.post_id` stores it for a reel. */
const SHORTCODE = /^[A-Za-z0-9_-]{5,40}$/;

/** A post's own address, built from a valid handle and id; null when either fails its platform's rule. */
export function postUrlOf(platform: VideoPlatform, handle: string, postId: string): string | null {
  if (platform === "instagram") return SHORTCODE.test(postId) ? `https://www.instagram.com/reel/${postId}/` : null;
  return postHref(handle, postId);
}

export async function getLatestPost(
  supabase: SupabaseClient,
  userId: string,
  platform: VideoPlatform,
): Promise<LatestPost | null> {
  const db = supabase as unknown as UntypedClient;

  const { data: account, error: accountError } = await db
    .from("connected_accounts")
    .select("id, handle")
    .eq("user_id", userId)
    .eq("platform", platform)
    .order("last_synced_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (accountError) throw new Error(`connected_accounts read failed: ${accountError.message}`);
  if (!account) return null;

  const { data: post, error: postError } = await db
    .from("account_posts")
    .select("post_id, posted_at, cover_url, views")
    .eq("account_id", account.id)
    .eq("user_id", userId)
    .eq("is_pinned", false)
    .not("posted_at", "is", null)
    .order("posted_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (postError) throw new Error(`account_posts read failed: ${postError.message}`);
  if (!post) return null;

  const url = postUrlOf(platform, String(account.handle), String(post.post_id));
  if (!url) return null;
  return {
    url,
    coverUrl: typeof post.cover_url === "string" && post.cover_url ? post.cover_url : null,
    postedAt: new Date(String(post.posted_at)).toISOString(),
    views: Number(post.views ?? 0),
  };
}
