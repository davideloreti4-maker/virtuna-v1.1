import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { readLead } from "../lead";

/** A one-table stub: answers what a `maybeSingle()` on funnel_leads would. */
function db(answer: { data: unknown; error: { message: string } | null }, seen: string[] = []) {
  return {
    from: (table: string) => {
      seen.push(table);
      const q = { select: () => q, eq: (_c: string, v: string) => (seen.push(v), q), maybeSingle: async () => answer };
      return q;
    },
  } as unknown as SupabaseClient;
}

describe("readLead", () => {
  it("reads the user's row", async () => {
    const seen: string[] = [];
    const row = { user_id: "u1", goal: "grow", platform: "tiktok", handle: "sierra", no_account: false };
    expect(await readLead(db({ data: row, error: null }, seen), "u1")).toEqual(row);
    expect(seen).toEqual(["funnel_leads", "u1"]);
  });
  it("answers null when there is none", async () => {
    expect(await readLead(db({ data: null, error: null }), "u1")).toBeNull();
  });
  it("throws on a read error (never a confident 'none')", async () => {
    await expect(readLead(db({ data: null, error: { message: "down" } }), "u1")).rejects.toThrow("down");
  });
});
