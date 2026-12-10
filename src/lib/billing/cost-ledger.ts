/**
 * THE COST LEDGER — one `usage_costs` row per model call or scrape, in dollars, attributed through
 * the usage scope (usage-context.ts).
 *
 * Phase 1 of the usage meter (spec 2026-12-08): written, never read by a gate. Best-effort all the
 * way down, like `recordUsage`: a write that fails is logged and dropped, and nothing here can throw
 * into, delay, or fail the call or the result it is metering. Each write is kept alive past the
 * response (`keepAlive`), so a call that finishes while a stream is still open is not lost when the
 * function would otherwise freeze.
 *
 * Delivery: a row is written `delivered = false` unless its action was already delivered in this
 * request. `markDelivered(action)` (called from `recordUsage`) waits for the request's pending writes
 * and flips that action's rows, and those of the action the scope is tagged with. Undelivered work
 * never counts against the user (spec rule 3).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { usageToUsd, type QwenUsage } from "@/lib/engine/qwen/cost";
import { createLogger } from "@/lib/logger";
import { keepAlive } from "@/lib/server/keep-alive";
import { createServiceClient } from "@/lib/supabase/service";

import { UNATTRIBUTED, currentUsageTag, noteDelivered, trackUsageWrite, type UsageTag } from "./usage-context";

const log = createLogger({ module: "billing.cost-ledger" });

export interface CostEntry {
  provider: "qwen" | "apify";
  /** The model id, or the Apify actor id. */
  model: string;
  /** The Apify run id. */
  providerRef?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  audioInputTokens?: number | null;
  /** Input tokens served from the provider's context cache. */
  cachedInputTokens?: number | null;
  usd: number;
  estimated: boolean;
}

/** The `usage_costs` insert shape. */
export interface CostRow {
  user_id: string | null;
  action: string;
  request_id: string | null;
  provider: "qwen" | "apify";
  model: string;
  provider_ref: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  audio_input_tokens: number | null;
  cached_input_tokens: number | null;
  usd: number;
  estimated: boolean;
  delivered: boolean;
  /** Which deployment wrote the row: Vercel's `production` / `preview` / `development`, or `local`. */
  env: string;
}

export interface CostLedgerWriter {
  insert(row: CostRow): Promise<void>;
  markDelivered(requestId: string, action: string): Promise<void>;
}

/** The deployment writing (and, for the meter, reading) ledger rows: Vercel's `production` / `preview` / `development`, or `local`. */
export function deploymentEnv(): string {
  return process.env.VERCEL_ENV || "local";
}

export function buildCostRow(entry: CostEntry, tag: UsageTag): CostRow {
  return {
    user_id: tag.userId,
    action: tag.action,
    request_id: tag.requestId,
    provider: entry.provider,
    model: entry.model,
    provider_ref: entry.providerRef ?? null,
    input_tokens: entry.inputTokens ?? null,
    output_tokens: entry.outputTokens ?? null,
    audio_input_tokens: entry.audioInputTokens ?? null,
    cached_input_tokens: entry.cachedInputTokens ?? null,
    // numeric(12,6): round here so the stored value is the value we computed with.
    usd: Math.max(0, Math.round(entry.usd * 1_000_000) / 1_000_000),
    estimated: entry.estimated,
    delivered: tag.delivered,
    // Dev and prod share one database. Production's meter counts production rows; any other deployment's meter
    // counts its own env's rows (owner, D2 2026-12-08), so a local or preview test never reads or moves a
    // customer's meter.
    env: deploymentEnv(),
  };
}

/**
 * The real writer. The service client is built on first use; without the service key (local dev)
 * it logs once and writes nothing. supabase-js RETURNS errors rather than throwing them, so each
 * error is thrown here on purpose, for `recordCost` to log.
 */
export function supabaseCostWriter(
  getClient: () => SupabaseClient = () => createServiceClient() as unknown as SupabaseClient,
): CostLedgerWriter {
  let client: SupabaseClient | null | undefined;
  const get = (): SupabaseClient | null => {
    if (client === undefined) {
      try {
        client = getClient();
      } catch (err) {
        client = null;
        log.warn("usage_cost_writer_disabled", { error: err instanceof Error ? err.message : String(err) });
      }
    }
    return client;
  };
  return {
    async insert(row) {
      const c = get();
      if (!c) return;
      const { error } = await c.from("usage_costs").insert(row);
      if (error) throw new Error(error.message);
    },
    async markDelivered(requestId, action) {
      const c = get();
      if (!c) return;
      const { error } = await c
        .from("usage_costs")
        .update({ delivered: true })
        .eq("request_id", requestId)
        .eq("action", action);
      if (error) throw new Error(error.message);
    },
  };
}

let writer: CostLedgerWriter | null = null;
const activeWriter = (): CostLedgerWriter => (writer ??= supabaseCostWriter());

/** The database is the I/O boundary: tests swap it for an in-memory writer. `null` restores the real one. */
export function _setCostWriterForTest(next: CostLedgerWriter | null): void {
  writer = next;
}

/**
 * Write one call's cost. Never throws, and the returned write never rejects. Callers do not await it;
 * one that records after an await of its own (recordRunCost) awaits it inside its own tracked write,
 * so a delivery waiting on that write also waits for the row to be stored.
 */
export function recordCost(entry: CostEntry): Promise<void> {
  const row = buildCostRow(entry, currentUsageTag());
  const write = activeWriter()
    .insert(row)
    .catch((err: unknown) => {
      log.warn("usage_cost_write_failed", {
        provider: row.provider,
        model: row.model,
        action: row.action,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  trackUsageWrite(write);
  keepAlive(write);
  return write;
}

/** The metering fetch's sink for DashScope calls (metered-fetch.ts). */
export function recordQwenUsage(model: string, usage: QwenUsage | null | undefined): void {
  const cost = usageToUsd(model, usage);
  recordCost({
    provider: "qwen",
    model,
    inputTokens: cost.inputTokens,
    outputTokens: cost.outputTokens,
    audioInputTokens: cost.audioInputTokens,
    cachedInputTokens: cost.cachedInputTokens,
    usd: cost.usd,
    estimated: cost.estimated,
  });
}

/**
 * `action` was delivered in this request: its cost rows count, and so do the rows of the action the
 * scope is tagged with. A route can gate one action and bill another (analyze gates `score` and bills
 * `remix`; explore gates `explore` and bills `explore_scrape`), and its rows carry the gate's action
 * (owner ruling: mark both). In chat, a skill billed outside its own scope marks the turn's `chat`
 * rows too. Never throws.
 */
export async function markDelivered(action: string): Promise<void> {
  const scoped = currentUsageTag().action;
  const actions = scoped === UNATTRIBUTED || scoped === action ? [action] : [action, scoped];
  // Synchronous: a row written after this line is stored delivered at once.
  let noted: ReturnType<typeof noteDelivered> = null;
  for (const a of actions) noted = noteDelivered(a);
  if (!noted) return;
  await Promise.allSettled(noted.pending);
  for (const a of actions) {
    try {
      await activeWriter().markDelivered(noted.requestId, a);
    } catch (err) {
      log.warn("usage_cost_deliver_failed", { action: a, error: err instanceof Error ? err.message : String(err) });
    }
  }
}
