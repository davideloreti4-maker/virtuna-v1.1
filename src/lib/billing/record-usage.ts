/**
 * RECORDING THE ACTION — one `reading_events` row per DELIVERED action.
 *
 * Called at the exact moment a paid action is DELIVERED: after the result is persisted, after the engine
 * succeeded. Never before. An action that was never delivered must never appear here: the entitlements count these
 * rows (`countActionRuns` in quota.ts — the demo's one free Test, the activation card), so a dead run would spend
 * a visitor's free Test.
 *
 * No price since phase 4 of the usage meter: what an action cost lives in `usage_costs` (cost-ledger.ts), in
 * dollars. The `credits` column is the credit meter's, `NOT NULL DEFAULT 10`; it is written as 0 so a new row never
 * reads as a 10-credit Reading. Nothing reads it any more.
 *
 * BEST-EFFORT, NEVER FATAL. A ledger write that fails must not take down a result the customer has already been
 * given. The failure is logged loudly instead.
 *
 * Writes with the SERVICE client: `reading_events` has no INSERT policy for users, by design.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { BillableAction } from "@/lib/pricing";
import { keepAlive } from "@/lib/server/keep-alive";
import type { NumenTier } from "@/lib/whop/config";

import { markDelivered } from "./cost-ledger";

/** Postgres: relation does not exist (the ledger migration not applied: nothing to write to). */
const UNDEFINED_TABLE = "42P01";

export interface RecordUsageInput {
  userId: string;
  /** The action delivered. Stored in the ledger's `mode` column ('score' and 'remix' predate this and keep their meaning). */
  action: BillableAction;
  /**
   * The delivered result's row id when the action has one (`analysis_results.id` for
   * Readings; thread-block ids are not ledger keys — null is fine).
   */
  analysisId?: string | null;
  /** The tier at the moment of delivery, so the history survives an upgrade. */
  tier?: NumenTier | null;
  /**
   * Does this action count toward an entitlement? Default true. `false` records a delivered-but-free action (a
   * comp) — still written, because an action that leaves no trace is unauditable.
   */
  billed?: boolean;
}

/** Minimal logger shape — the routes' scoped loggers satisfy it. */
interface Log {
  warn: (msg: string, meta?: Record<string, unknown>) => void;
}

export async function recordUsage(service: SupabaseClient, input: RecordUsageInput, log?: Log): Promise<void> {
  const { userId, action, analysisId = null, tier = null, billed = true } = input;

  const row = {
    user_id: userId,
    analysis_id: analysisId,
    mode: action,
    tier,
    billed,
    // The credit meter's column, NOT NULL DEFAULT 10: an explicit 0, so no new row reads as a 10-credit Reading.
    credits: 0,
  };

  try {
    const { error } = await service.from("reading_events").insert(row);
    if (!error || error.code === UNDEFINED_TABLE) return;
    log?.warn("usage_event_write_failed", { action, analysisId, error: error.message });
  } catch (err) {
    log?.warn("usage_event_write_failed", {
      action,
      analysisId,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    // The usage ledger: this request's cost rows for `action` now count (cost-ledger.ts). AFTER the
    // ledger write, on every way out of it, so this write never depends on the cost ledger. Not
    // awaited (it waits for the request's pending cost writes, and a delivered result never waits on
    // our accounting), but kept alive past the response.
    keepAlive(markDelivered(action));
  }
}
