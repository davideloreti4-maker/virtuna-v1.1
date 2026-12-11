/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb } from "@/test/fake-db";

const h = vi.hoisted(() => ({ user: null as null | Record<string, unknown>, db: null as unknown as FakeDb }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));

import { GET, POST } from "../route";

const U = "00000000-0000-4000-8000-0000000000b1";
const post = (body: unknown, headers: Record<string, string> = { "Content-Type": "application/json" }) =>
  POST(new Request("http://localhost/api/funnel/first-run", { method: "POST", headers, body: JSON.stringify(body) }));

describe("/api/funnel/first-run", () => {
  it("401 signed out", async () => {
    h.user = null;
    h.db = fakeDb();
    expect((await GET(new Request("http://localhost/api/funnel/first-run"))).status).toBe(401);
    expect((await post({ action: "test_started" })).status).toBe(401);
  });

  it("GET: the read, never cached; 503 when a read fails", async () => {
    h.user = { id: U, is_anonymous: true };
    h.db = fakeDb();
    const res = await GET(new Request("http://localhost/api/funnel/first-run"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ userId: U, firstRun: null, confirm: null });
    h.db = fakeDb({}, { failOn: { funnel_leads: { message: "down" } } });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await GET(new Request("http://localhost/api/funnel/first-run"))).status).toBe(503);
    expect(logged).toHaveBeenCalledWith("[funnel/first-run] read failed", "funnel_leads read failed: down");
    logged.mockRestore();
  });

  it("POST: 415 without JSON, 400 for a bad action, 204 for a stamp", async () => {
    h.user = { id: U, is_anonymous: true };
    h.db = fakeDb({ funnel_leads: [{ user_id: U, goal: "grow", no_account: false, paid_at: "2026-12-10T11:00:00Z" }] });
    expect((await post({ action: "test_started" }, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await post({ action: "nope" })).status).toBe(400);
    expect((await post({ action: "test_started" })).status).toBe(204);
    expect(h.db.rows("funnel_leads")[0]!.first_test_started_at).toBeTruthy();
  });

  it("POST: 202 with the build's id, 409 with its reason, 500 when a write fails", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 202 })));
    h.user = { id: U, is_anonymous: true };
    const paidLead = { user_id: U, goal: "grow", no_account: true, paid_at: "2026-12-10T11:00:00Z", build_id: null };
    h.db = fakeDb({ funnel_leads: [paidLead] });
    const queued = await post({ action: "niche", description: "busy parents who meal-prep" });
    expect(queued.status).toBe(202);
    expect(await queued.json()).toEqual({ buildId: h.db.rows("audience_builds")[0]!.id });

    const refused = await post({ action: "retry" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: "nothing_to_retry" });

    h.db = fakeDb({ funnel_leads: [paidLead] }, { failOn: { audience_builds: { message: "down" } } });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await post({ action: "niche", description: "busy parents" });
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "server_error" });
    expect(logged).toHaveBeenCalledWith("[funnel/first-run] action failed", "niche", "audience_builds count failed: down");
    logged.mockRestore();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
});
