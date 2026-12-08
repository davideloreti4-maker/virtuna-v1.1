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
import { metered, noteUsageUser } from "../usage-context";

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

/** The till's write answering each insert in turn: an error, success (null), or a throw. */
function scriptedTill(answers: Array<{ code: string; message: string } | null | Error>): SupabaseClient {
  let i = 0;
  const insert = async () => {
    const answer = answers[i++] ?? null;
    if (answer instanceof Error) throw answer;
    return { error: answer };
  };
  return { from: () => ({ insert }) } as unknown as SupabaseClient;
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

  // The credit write must not wait on, or depend on, the cost ledger: it is attempted first.
  it("the credit write is attempted before the cost ledger hears of the delivery", async () => {
    const { writer, rows } = memoryWriter();
    const storedAs: boolean[] = [];
    _setCostWriterForTest({
      ...writer,
      insert: async (row) => {
        storedAs.push(row.delivered);
        await writer.insert(row);
      },
    });
    // A probe cost written from inside the credit insert: the ledger must not know of the delivery yet.
    const till = {
      from: () => ({
        insert: async () => {
          recordCost(call);
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;

    await metered(async () => {
      noteUsageUser("user-1", "hooks");
      await recordUsage(till, { userId: "user-1", action: "hooks" });
    })();

    await vi.waitFor(() => expect(rows[0]?.delivered).toBe(true));
    expect(storedAs).toEqual([false]);
  });

  it.each<[string, Array<{ code: string; message: string } | null | Error>]>([
    ["the credit write succeeds", [null]],
    ["the credits table is missing", [{ code: "42P01", message: "no relation" }]],
    ["the credits column is missing and the retry succeeds", [{ code: "42703", message: "no column" }, null]],
    ["the credits column is missing and the retry fails", [{ code: "42703", message: "no column" }, { code: "23514", message: "check" }]],
    ["the credit write is refused", [{ code: "23514", message: "check" }]],
    ["the credit write throws", [new Error("network down")]],
  ])("the request's cost rows are delivered whatever the credit write does: %s", async (_, answers) => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);

    await metered(async () => {
      noteUsageUser("user-1", "hooks");
      recordCost(call);
      await recordUsage(scriptedTill(answers), { userId: "user-1", action: "hooks" }, { warn: () => {} });
    })();

    await vi.waitFor(() => expect(rows[0]?.delivered).toBe(true));
    expect(rows).toHaveLength(1);
  });
});
