import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { KICK_TIMEOUT_MS, kickBuild, queueBuild, queueBuildFromLead } from "../build-queue";
import type { FunnelLeadRow } from "../lead";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const ACTIVE = new Set(["queued", "running"]);
/** The migration's partial unique index: one queued or running build per user. */
const oneActive = (row: Row, rows: Row[]) =>
  ACTIVE.has(String(row.status)) && rows.some((r) => r.user_id === row.user_id && ACTIVE.has(String(r.status)));
const leadRow = (over: Partial<FunnelLeadRow> = {}): Row => ({ user_id: U, goal: "sell", platform: "tiktok", handle: "sierra", no_account: false, email: "a@b.co", build_id: null, ...over });

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("queueBuild", () => {
  it("queues an account build and points the lead at it", async () => {
    const db = fakeDb({ funnel_leads: [leadRow()] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "sell", kind: "account", platform: "tiktok", handle: "sierra" }, NOW);
    expect(b).toMatchObject({ user_id: U, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "sell", status: "queued", heartbeat_at: NOW.toISOString() });
    expect(db.rows("funnel_leads")[0]!.build_id).toBe(b.id);
  });

  it("a described build is on the custom platform with no handle", async () => {
    const db = fakeDb({ funnel_leads: [leadRow({ no_account: true, handle: null })] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "grow", kind: "described", description: "busy parents who meal-prep" }, NOW);
    expect(b).toMatchObject({ kind: "described", platform: "custom", handle: null, description: "busy parents who meal-prep" });
  });

  it("a second queue while one is active returns that one; no second row", async () => {
    const running: Row = { id: "b-run", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", status: "running" };
    const db = fakeDb({ funnel_leads: [leadRow()], audience_builds: [running] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "grow", kind: "account", platform: "tiktok", handle: "other" }, NOW);
    expect(b.id).toBe("b-run");
    expect(db.rows("audience_builds")).toHaveLength(1);
    expect(db.rows("funnel_leads")[0]!.build_id).toBe("b-run");
  });

  it("a finished build does not block a new one", async () => {
    const thin: Row = { id: "b-thin", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", status: "thin" };
    const db = fakeDb({ funnel_leads: [leadRow()], audience_builds: [thin] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "grow", kind: "account", platform: "instagram", handle: "sierra.ig" }, NOW);
    expect(b.id).not.toBe("b-thin");
    expect(db.rows("audience_builds")).toHaveLength(2);
  });

  it("any other insert error throws", async () => {
    const db = fakeDb({ funnel_leads: [leadRow()] }, { failOn: { audience_builds: { code: "42501", message: "permission denied" } } });
    await expect(queueBuild(db.client, { userId: U, goal: "grow", kind: "account", platform: "tiktok", handle: "s" }, NOW)).rejects.toThrow(/permission denied/);
  });
});

describe("queueBuildFromLead", () => {
  it("builds the lead's account with its goal", async () => {
    const db = fakeDb({ funnel_leads: [leadRow()] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuildFromLead(db.client, leadRow() as unknown as FunnelLeadRow, NOW);
    expect(b).toMatchObject({ kind: "account", handle: "sierra", platform: "tiktok", goal: "sell" });
  });

  it("nothing for a lead without an account (the niche comes after paying)", async () => {
    const db = fakeDb({ funnel_leads: [leadRow({ no_account: true, handle: null })] });
    expect(await queueBuildFromLead(db.client, leadRow({ no_account: true, handle: null }) as unknown as FunnelLeadRow, NOW)).toBeNull();
    expect(db.rows("audience_builds")).toHaveLength(0);
  });
});

describe("kickBuild", () => {
  it("asks the runner with the cron secret and answers whether it took the build", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 202 }));
    expect(await kickBuild("b1", fetcher as unknown as typeof fetch)).toBe(true);
    expect(fetcher).toHaveBeenCalledWith("https://attilalabs.com/api/builds/run", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer s3cret" },
      body: JSON.stringify({ buildId: "b1" }),
      signal: expect.any(AbortSignal),
      redirect: "error",
    });
  });

  it("409 (another kick holds it) is false and logs nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await kickBuild("b1", (async () => new Response(null, { status: 409 })) as unknown as typeof fetch)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("any other answer (401) is false and logged with the build and the status, never the secret", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await kickBuild("b-401", (async () => new Response(null, { status: 401 })) as unknown as typeof fetch)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0]![0]);
    expect(line).toContain("b-401");
    expect(line).toContain("401");
    expect(line).not.toContain("s3cret");
  });

  describe("against a real server that redirects", () => {
    let server: Server;
    let landed: string[];
    beforeEach(async () => {
      landed = [];
      server = createServer((req, res) => {
        if (req.url === "/api/builds/run") {
          res.writeHead(302, { Location: "/elsewhere" });
          res.end();
          return;
        }
        landed.push(`${req.method} ${req.url} auth=${req.headers.authorization ?? "none"}`);
        res.writeHead(200);
        res.end();
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      vi.stubEnv("NEXT_PUBLIC_APP_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    });
    afterEach(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it("a redirected app URL fails loudly: false, logged, and the redirect is never followed", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await kickBuild("b-redirect")).toBe(false);
      expect(landed).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]![0]);
      expect(line).toContain("b-redirect");
      expect(line).not.toContain("s3cret");
    });
  });

  it("without CRON_SECRET it sends nothing; a network failure is false, never a throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("CRON_SECRET", "");
    const fetcher = vi.fn();
    expect(await kickBuild("b1", fetcher as unknown as typeof fetch)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect(await kickBuild("b1", (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("offline"));
  });

  it("a runner that does not answer within the kick's deadline is false, never a throw", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The real deadline is KICK_TIMEOUT_MS; the test shortens the clock, not the abort: the signal still fires.
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    const deadline = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => realTimeout(20));
    // A fetch that hangs until its signal aborts it, as fetch does.
    const hanging = (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
    const started = Date.now();
    expect(await kickBuild("b1", hanging as unknown as typeof fetch)).toBe(false);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(deadline).toHaveBeenCalledWith(KICK_TIMEOUT_MS);
    expect(KICK_TIMEOUT_MS).toBe(5_000);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("aborted due to timeout"));
  });
});
