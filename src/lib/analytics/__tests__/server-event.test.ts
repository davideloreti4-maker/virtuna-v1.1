import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordServerEvent } from "../server-event";

function db(result: { error: { message: string } | null } | Error) {
  const inserted: unknown[] = [];
  const client = {
    from: (t: string) => ({
      insert: async (row: unknown) => {
        inserted.push([t, row]);
        if (result instanceof Error) throw result;
        return result;
      },
    }),
  } as unknown as SupabaseClient;
  return { client, inserted };
}

describe("recordServerEvent", () => {
  it("writes the row with the browser's session id", async () => {
    const { client, inserted } = db({ error: null });
    await recordServerEvent(client, { event: "trial_started", sessionId: "11111111-1111-4111-8111-111111111111", userId: "u1", payload: { flow: "v3" } });
    expect(inserted).toEqual([
      ["funnel_events", { event: "trial_started", session_id: "11111111-1111-4111-8111-111111111111", user_id: "u1", payload: { flow: "v3" }, origin: "server", path: null }],
    ]);
  });
  it("mints a session id when none is known", async () => {
    const { client, inserted } = db({ error: null });
    await recordServerEvent(client, { event: "trial_started", sessionId: null, userId: "u1" });
    expect((inserted[0] as [string, { session_id: string }])[1].session_id).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("never throws", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(recordServerEvent(db(new Error("down")).client, { event: "trial_started", sessionId: null, userId: "u1" })).resolves.toBeUndefined();
    await expect(recordServerEvent(db({ error: { message: "rls" } }).client, { event: "trial_started", sessionId: null, userId: "u1" })).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
