import type { SupabaseClient } from "@supabase/supabase-js";

import { recordServerEvent } from "@/lib/analytics/server-event";

/**
 * Part 2's server steps of `funnel_step` (spec part 2, "Events"), with the lead's `funnel_session_id` so they join the
 * browser's. The questions they answer: how long from `trial_started` to `build_ready`, and how many see their first
 * result. Never throws (recordServerEvent's rule).
 */
export type FunnelV3ServerStep = "build_started" | "build_ready" | "build_failed" | "ready_mail_sent";

export function recordStep(
  db: SupabaseClient,
  userId: string,
  sessionId: string | null,
  step: FunnelV3ServerStep,
  payload: Record<string, unknown> = {},
): Promise<void> {
  return recordServerEvent(db, { event: "funnel_step", sessionId, userId, payload: { ...payload, step, flow: "v3" } });
}
