/**
 * GET /api/account-posts/latest?platform=tiktok|instagram — the signed-in creator's latest post, as a link to test
 * (spec 2026-12-07 §2-B; the funnel calls it after a build). Own rows only (session client + RLS).
 *
 *   200 { url, coverUrl, postedAt } · 404 { error: "no_posts" } · 400 { error: "invalid_platform" }
 *   401 { error: "unauthorized" }   · 500 { error: "server_error" } (the database's text goes to the log only)
 *
 * account_posts is written before `done`; read /api/account-posts/latest after `done` (of the calibrate stream,
 * POST /api/audiences/calibrate).
 *
 * Auth first: a signed-out caller is answered before the platform is read. Read-only GET: no csrfGuard.
 */
import { getLatestPost } from "@/lib/account-metrics/latest-post";
import type { VideoPlatform } from "@/lib/platform/video-link";
import { createClient } from "@/lib/supabase/server";

const PLATFORMS: ReadonlySet<string> = new Set<VideoPlatform>(["tiktok", "instagram"]);
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const platform = new URL(request.url).searchParams.get("platform");
  if (platform === null || !PLATFORMS.has(platform)) {
    return Response.json({ error: "invalid_platform" }, { status: 400, headers: NO_STORE });
  }

  try {
    const latest = await getLatestPost(supabase, user.id, platform as VideoPlatform);
    if (!latest) return Response.json({ error: "no_posts" }, { status: 404, headers: NO_STORE });
    return Response.json(latest, { headers: NO_STORE });
  } catch (err) {
    console.error("[account-posts/latest] read failed:", err instanceof Error ? err.message : String(err));
    return Response.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
