/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

let user: { id: string; email: string | null; is_anonymous: boolean } | null = null;
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ rpc }) }));

import { POST } from "../route";

const req = (body = "{}") =>
  new Request("https://attilalabs.com/api/funnel/restore", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://attilalabs.com" },
    body,
  });

beforeEach(() => {
  user = null;
  rpc.mockReset();
});

describe("POST /api/funnel/restore", () => {
  it("refuses an anonymous or signed-out caller", async () => {
    expect((await POST(req())).status).toBe(401);
    user = { id: "u", email: null, is_anonymous: true };
    expect((await POST(req())).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("moves by the caller's own verified email, never one from the body", async () => {
    user = { id: "u1", email: "buyer@example.com", is_anonymous: false };
    rpc.mockResolvedValue({ data: "moved", error: null });
    const res = await POST(req(JSON.stringify({ email: "someone-else@example.com", p_email: "someone-else@example.com" })));
    expect(rpc).toHaveBeenCalledWith("move_paid_anonymous_plan", { p_to: "u1", p_email: "buyer@example.com" });
    expect(await res.json()).toEqual({ outcome: "moved" });
  });
  it("a database error is a 500, not a silent 'none'", async () => {
    user = { id: "u1", email: "buyer@example.com", is_anonymous: false };
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect((await POST(req())).status).toBe(500);
  });
});
