/** @vitest-environment node */
/**
 * POST /api/builds/run — internal, the cron's secret. Real: the route, the claim's use, the runner. Stood in for: the
 * database (fakeDb, its claim as in build-runner.test.ts) and the scrape + model.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb } from "@/test/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: vi.fn(async () => ({ fallback: "general", reason: "thin" })) }));
vi.mock("@/lib/email/send", () => ({ mailConfigured: () => false, sendMail: vi.fn() }));

import { POST } from "../route";

const ID = "00000000-0000-4000-8000-0000000000c1";
const call = (body: unknown, secret: string | null = "s3cret") =>
  POST(new Request("http://localhost/api/builds/run", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  h.db = fakeDb(
    { audience_builds: [{ id: ID, user_id: "u1", kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", status: "queued", step: 0, videos_read: 0, attempts: 0 }] },
    {
      rpc: {
        claim_audience_build: (args, tables) => {
          const row = (tables.get("audience_builds") ?? []).find((r) => r.id === args.p_id && r.status === "queued");
          if (!row) return [];
          Object.assign(row, { status: "running", attempts: Number(row.attempts) + 1 });
          return [{ ...row }];
        },
      },
    },
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/builds/run", () => {
  it("401 without the cron secret", async () => {
    expect((await call({ buildId: ID }, null)).status).toBe(401);
    expect((await call({ buildId: ID }, "wrong")).status).toBe(401);
  });

  it("400 without a build id", async () => {
    expect((await call({ buildId: "not-a-uuid" })).status).toBe(400);
  });

  it("202 once claimed, and the build runs after the answer", async () => {
    const res = await call({ buildId: ID });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ claimed: true, buildId: ID });
    await vi.waitFor(() => expect(h.db.rows("audience_builds")[0]!.status).toBe("thin"));
  });

  it("409 when the build is not queued (already running, or done)", async () => {
    h.db.rows("audience_builds")[0]!.status = "running";
    const res = await call({ buildId: ID });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ claimed: false });
  });

  it("500 when the claim itself fails, and the row is left queued", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    h.db = fakeDb({ audience_builds: [{ id: ID, user_id: "u1", status: "queued", attempts: 0 }] });
    const res = await call({ buildId: ID });
    expect(res.status).toBe(500);
    expect(h.db.rows("audience_builds")[0]!.status).toBe("queued");
    expect(consoleError).toHaveBeenCalledWith("[builds/run] claim failed", expect.any(Error));
  });
});
