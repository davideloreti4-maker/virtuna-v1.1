/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * POST /api/funnel, the anonymous beacon sink. Only the Supabase clients are faked (the auth server and the database
 * are I/O); the route's own checks run. An event only the server records (`SERVER_ONLY_EVENTS`) is dropped like an
 * unknown name: a beaconed `trial_started` would forge the paid count.
 */
const inserted: { table: string; row: unknown }[] = [];
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      insert: async (row: unknown) => {
        inserted.push({ table, row });
        return { error: null };
      },
    }),
  }),
}));

import { POST } from "../route";

const SESSION = "11111111-1111-4111-8111-111111111111";

const beacon = (event: string, payload: Record<string, unknown> = {}) =>
  new Request("https://attilalabs.com/api/funnel", {
    method: "POST",
    headers: { "content-type": "text/plain", host: "attilalabs.com", referer: "https://attilalabs.com/start?step=locked" },
    body: JSON.stringify({ event, sessionId: SESSION, payload }),
  });

afterEach(() => {
  inserted.length = 0;
});

describe("POST /api/funnel", () => {
  it("drops a browser's trial_started: 204, nothing written", async () => {
    const res = await POST(beacon("trial_started", { flow: "v3" }));
    expect(res.status).toBe(204);
    expect(inserted).toEqual([]);
  });

  it("still writes a browser's funnel_step", async () => {
    const res = await POST(beacon("funnel_step", { step: "locked", flow: "v3" }));
    expect(res.status).toBe(204);
    expect(inserted).toEqual([
      {
        table: "funnel_events",
        row: {
          event: "funnel_step",
          session_id: SESSION,
          user_id: null,
          payload: { step: "locked", flow: "v3" },
          origin: "attilalabs.com",
          path: "/start",
        },
      },
    ]);
  });
});
