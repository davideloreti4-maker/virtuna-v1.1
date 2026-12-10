import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { recordUsage } from "../record-usage";

/**
 * The ledger writer: one `reading_events` row per DELIVERED action — the entitlements count these rows (the demo's
 * one free Test, the activation card), and they are the action history. Since phase 4 there is no price: the
 * `credits` column (NOT NULL DEFAULT 10, from the credit meter) is written as 0, so a new row never reads as a
 * 10-credit Reading. Best-effort: a ledger failure never throws into the route.
 */

function stubService(errors: Array<{ code: string; message: string } | null>) {
  const inserts: Record<string, unknown>[] = [];
  let call = 0;
  const insert = vi.fn((row: Record<string, unknown>) => {
    inserts.push(row);
    const error = errors[call] ?? null;
    call += 1;
    return Promise.resolve({ error });
  });
  return {
    client: { from: vi.fn(() => ({ insert })) } as unknown as SupabaseClient,
    inserts,
    insert,
  };
}

describe("recordUsage — the delivered-action ledger", () => {
  it("writes one row per delivered action, with no price", async () => {
    const { client, inserts } = stubService([null]);
    await recordUsage(client, { userId: "u1", action: "hooks", tier: "pro" });
    expect(inserts).toEqual([{ user_id: "u1", analysis_id: null, mode: "hooks", tier: "pro", billed: true, credits: 0 }]);
  });

  it("a Reading carries its analysis id, and still no price", async () => {
    const { client, inserts } = stubService([null]);
    await recordUsage(client, { userId: "u1", action: "score", analysisId: "abc123def456", tier: "starter" });
    expect(inserts[0]).toMatchObject({ mode: "score", analysis_id: "abc123def456", credits: 0 });
  });

  it("writes unbilled comp rows too — an invisible free action is unauditable", async () => {
    const { client, inserts } = stubService([null]);
    await recordUsage(client, { userId: "u1", action: "score", billed: false });
    expect(inserts[0]).toMatchObject({ billed: false, credits: 0 });
  });

  it("is silent when the ledger table does not exist yet (42P01)", async () => {
    const { client } = stubService([{ code: "42P01", message: "no relation" }]);
    const log = { warn: vi.fn() };
    await expect(
      recordUsage(client, { userId: "u1", action: "score" }, log)
    ).resolves.toBeUndefined();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("writes once: a failed insert is logged, never retried with another shape", async () => {
    const { client, inserts } = stubService([{ code: "42703", message: "column credits does not exist" }]);
    const log = { warn: vi.fn() };
    await recordUsage(client, { userId: "u1", action: "score" }, log);
    expect(inserts).toHaveLength(1);
    expect(log.warn).toHaveBeenCalledWith("usage_event_write_failed", expect.objectContaining({ action: "score" }));
  });

  it("NEVER throws into the route — a delivered result outranks our accounting", async () => {
    const boom = {
      from: vi.fn(() => ({
        insert: vi.fn(() => Promise.reject(new Error("network down"))),
      })),
    } as unknown as SupabaseClient;
    const log = { warn: vi.fn() };

    await expect(
      recordUsage(boom, { userId: "u1", action: "hooks" }, log)
    ).resolves.toBeUndefined();
    expect(log.warn).toHaveBeenCalledWith(
      "usage_event_write_failed",
      expect.objectContaining({ action: "hooks" })
    );
  });

  it("logs (and survives) a real insert error", async () => {
    const { client } = stubService([{ code: "23514", message: "check violation" }]);
    const log = { warn: vi.fn() };
    await recordUsage(client, { userId: "u1", action: "ideas" }, log);
    expect(log.warn).toHaveBeenCalledWith(
      "usage_event_write_failed",
      expect.objectContaining({ action: "ideas" })
    );
  });
});
