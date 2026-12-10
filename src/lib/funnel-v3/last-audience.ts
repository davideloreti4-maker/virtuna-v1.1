/**
 * last-audience.ts — the audience new chats use, set when a server-run build ends `done` (spec deviation 8: as the
 * guided build makes it in the browser). Written by the runner, and by the cron's recovery of a build that stalled
 * after it saved its audience. Its own module so the 15-minute cron does not load the build pipeline.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { createLogger } from "@/lib/logger";

const log = createLogger({ module: "funnel-v3.last-audience" });

/** `user_settings.last_audience_id` for `userId`. Never throws: the build is done either way, so a failure is logged. */
export async function setLastAudience(db: SupabaseClient, userId: string, audienceId: string): Promise<void> {
  try {
    const { error } = await db
      .from("user_settings")
      .upsert({ user_id: userId, last_audience_id: audienceId }, { onConflict: "user_id" });
    if (error) log.warn("last audience not set", { userId, audienceId, error: error.message });
  } catch (e) {
    log.warn("last audience not set", { userId, audienceId, err: e instanceof Error ? e.message : String(e) });
  }
}
