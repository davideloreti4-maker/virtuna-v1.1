/**
 * THE ATTRIBUTION SEAMS, run for real: the gate names the user and action (`getCreditQuotaVerdict`,
 * quota.ts) and the till marks them delivered (`recordUsage`, record-usage.ts). Every billing route
 * but chat and calibrate is attributed only through these two lines. Only I/O is faked: the gate's
 * Supabase client, the till's service client and the ledger's writer.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BillableAction } from "@/lib/pricing";

import { _setCostWriterForTest, recordCost, type CostLedgerWriter, type CostRow } from "../cost-ledger";
import { getCreditQuotaVerdict } from "../quota";
import { recordUsage } from "../record-usage";
import { metered } from "../usage-context";

function memoryWriter() {
  const rows: CostRow[] = [];
  const writer: CostLedgerWriter = {
    async insert(row) {
      rows.push(row);
    },
    async markDelivered(requestId, action) {
      for (const r of rows) if (r.request_id === requestId && r.action === action) r.delivered = true;
    },
  };
  return { writer, rows };
}

/** The gate's reads: a Pro subscriber with nothing spent this period. */
function gateDb(): SupabaseClient {
  const subscription = {
    select: () => subscription,
    eq: () => subscription,
    maybeSingle: async () => ({ data: { virtuna_tier: "pro" }, error: null }),
  };
  return { from: () => subscription, rpc: async () => ({ data: 0, error: null }) } as unknown as SupabaseClient;
}

/** The till's write: the `reading_events` insert succeeds. */
function tillDb(): SupabaseClient {
  return { from: () => ({ insert: async () => ({ error: null }) }) } as unknown as SupabaseClient;
}

const call = { provider: "qwen" as const, model: "qwen4-max", inputTokens: 100, outputTokens: 10, usd: 0.000195, estimated: false };

// Back to the shared setup's no-op writer (src/test/setup.ts), not the real database one.
afterEach(() => _setCostWriterForTest({ insert: async () => {}, markDelivered: async () => {} }));

describe("usage attribution through the gate and the till", () => {
  it.each<[string, BillableAction, BillableAction]>([
    ["the same action", "hooks", "hooks"],
    ["a different action (analyze gates score, bills remix)", "score", "remix"],
  ])("a call after the gate is the gate's user and action, delivered when billed: %s", async (_, gated, billed) => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);

    await metered(async () => {
      const verdict = await getCreditQuotaVerdict(gateDb(), { id: "user-1" }, gated);
      expect(verdict.allowed).toBe(true);
      recordCost(call); // a model call made after the gate
      await recordUsage(tillDb(), { userId: "user-1", action: billed });
    })();

    await vi.waitFor(() => expect(rows[0]?.delivered).toBe(true));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: "user-1", action: gated, delivered: true });
  });
});
