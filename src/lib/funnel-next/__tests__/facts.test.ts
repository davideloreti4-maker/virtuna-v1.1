import { afterEach, describe, expect, it, vi } from "vitest";
import { loadServerFacts } from "../facts";

type Rows = Partial<Record<"user_subscriptions" | "audiences" | "analysis_results", unknown>>;
/** Answers every chain the facts and the free-build gate build, per table; `count` for the gate's head read. */
function db(rows: Rows, count = 0) {
  return {
    from(table: keyof Rows) {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: rows[table] ?? null, error: null });
      chain.then = (ok: (v: unknown) => void) => ok({ data: rows[table] ?? [], error: null, count });
      return chain;
    },
  } as never;
}
const user = { id: "u1", is_anonymous: true };
const now = new Date("2026-12-08T12:00:00Z");

afterEach(() => vi.unstubAllEnvs());

describe("loadServerFacts", () => {
  it("a new anonymous visitor: no plan, nothing built, free", async () => {
    expect(await loadServerFacts(db({}), user, "203.0.113.7", { now, peek: async () => "free" })).toEqual({
      userId: "u1", anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free",
    });
  });
  it("reads the newest own audience and the newest result with their times", async () => {
    const f = await loadServerFacts(
      db({ audiences: [{ id: "aud-1", created_at: "2026-12-08T11:58:00Z" }], analysis_results: [{ id: "res-1", created_at: "2026-12-08T11:59:00Z" }] }),
      user, null, { now, peek: async () => "open" },
    );
    expect(f.audience).toEqual({ id: "aud-1", createdAt: Date.parse("2026-12-08T11:58:00Z") });
    expect(f.latestResult).toEqual({ id: "res-1", createdAt: Date.parse("2026-12-08T11:59:00Z") });
  });
  it("pay-first over the IP's free builds", async () => {
    expect((await loadServerFacts(db({}), user, "203.0.113.7", { now, peek: async () => "over" })).freeBuild).toBe("pay-first");
  });
  it("pay-first for a second build after a successful one (the free-build gate, while enforced)", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
    expect((await loadServerFacts(db({}, 1), user, null, { now, peek: async () => "free" })).freeBuild).toBe("pay-first");
  });
  it("a plan: hasPlan, and the bucket is never read", async () => {
    const peek = vi.fn(async () => "over" as const);
    const f = await loadServerFacts(db({ user_subscriptions: { virtuna_tier: "starter" } }), user, "203.0.113.7", { now, peek });
    expect(f).toMatchObject({ hasPlan: true, freeBuild: "free" });
    expect(peek).not.toHaveBeenCalled();
  });
});
