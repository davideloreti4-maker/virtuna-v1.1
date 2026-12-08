import { afterEach, describe, expect, it, vi } from "vitest";
import { FactsUnavailableError, loadServerFacts } from "../facts";

type Table = "user_subscriptions" | "audiences" | "analysis_results";
type Rows = Partial<Record<Table, unknown>>;
type Call = [method: string, ...args: unknown[]];

/**
 * Supabase as a table-keyed stub (the I/O boundary). Every `from()` chain records its calls, so the filters the
 * facts build are asserted, not ignored. `count` answers the free-build gate's head read; `fail` makes one table's
 * reads return an error, as supabase-js does (it returns errors, it does not throw).
 */
function db(rows: Rows, opts: { count?: number; fail?: Table } = {}) {
  const chains: { table: Table; calls: Call[] }[] = [];
  const client = {
    from(table: Table) {
      const calls: Call[] = [];
      chains.push({ table, calls });
      const error = table === opts.fail ? { code: "57014", message: "canceling statement due to statement timeout" } : null;
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) {
        chain[m] = (...args: unknown[]) => {
          calls.push([m, ...args]);
          return chain;
        };
      }
      chain.maybeSingle = async () => {
        calls.push(["maybeSingle"]);
        return { data: error ? null : (rows[table] ?? null), error };
      };
      chain.then = (ok: (v: unknown) => void) => ok({ data: error ? null : (rows[table] ?? []), error, count: opts.count ?? 0 });
      return chain;
    },
  };
  return { client: client as never, chains };
}
const user = { id: "u1", is_anonymous: true };
const now = new Date("2026-12-08T12:00:00Z");

afterEach(() => vi.unstubAllEnvs());

describe("loadServerFacts", () => {
  it("a new anonymous visitor: no plan, nothing built, free", async () => {
    expect(await loadServerFacts(db({}).client, user, "203.0.113.7", { now, peek: async () => "free" })).toEqual({
      userId: "u1", anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free",
    });
  });
  it("reads the newest own audience and the newest result with their times", async () => {
    const f = await loadServerFacts(
      db({ audiences: [{ id: "aud-1", created_at: "2026-12-08T11:58:00Z" }], analysis_results: [{ id: "res-1", created_at: "2026-12-08T11:59:00Z" }] }).client,
      user, null, { now, peek: async () => "open" },
    );
    expect(f.audience).toEqual({ id: "aud-1", createdAt: Date.parse("2026-12-08T11:58:00Z") });
    expect(f.latestResult).toEqual({ id: "res-1", createdAt: Date.parse("2026-12-08T11:59:00Z") });
  });
  it("scopes every read to the user: own built audiences, live results, newest first (a null time last)", async () => {
    // The free-build gate's own reads (while enforced) are not this test's; pin it off so the shell's env cannot add them.
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "false");
    const d = db({});
    await loadServerFacts(d.client, user, null, { now, peek: async () => "free" });
    const readOf = (table: Table) => d.chains.filter((c) => c.table === table).map((c) => c.calls);
    expect(readOf("user_subscriptions")).toEqual([[["select", "*"], ["eq", "user_id", "u1"], ["maybeSingle"]]]);
    expect(readOf("audiences")).toEqual([
      [
        ["select", "id, created_at"],
        ["eq", "user_id", "u1"],
        ["eq", "is_general", false],
        ["eq", "is_preset", false],
        ["not", "signature", "is", null],
        ["order", "created_at", { ascending: false }],
        ["limit", 1],
      ],
    ]);
    expect(readOf("analysis_results")).toEqual([
      [
        ["select", "id, created_at"],
        ["eq", "user_id", "u1"],
        ["is", "deleted_at", null],
        ["order", "created_at", { ascending: false, nullsFirst: false }],
        ["limit", 1],
      ],
    ]);
  });
  it("pay-first over the IP's free builds", async () => {
    expect((await loadServerFacts(db({}).client, user, "203.0.113.7", { now, peek: async () => "over" })).freeBuild).toBe("pay-first");
  });
  it("pay-first for a second build after a successful one (the free-build gate, while enforced)", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
    expect((await loadServerFacts(db({}, { count: 1 }).client, user, null, { now, peek: async () => "free" })).freeBuild).toBe("pay-first");
  });
  it("a plan: hasPlan, and the bucket is never read", async () => {
    const peek = vi.fn(async () => "over" as const);
    const f = await loadServerFacts(db({ user_subscriptions: { virtuna_tier: "starter" } }).client, user, "203.0.113.7", { now, peek });
    expect(f).toMatchObject({ hasPlan: true, freeBuild: "free" });
    expect(peek).not.toHaveBeenCalled();
  });
  it.each([
    ["user_subscriptions", "subscription"],
    ["audiences", "audience"],
    ["analysis_results", "result"],
  ] as const)("a failed %s read throws FactsUnavailableError, never a confident nothing", async (table, read) => {
    const peek = vi.fn(async () => "free" as const);
    const err = await loadServerFacts(db({}, { fail: table }).client, user, "203.0.113.7", { now, peek }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FactsUnavailableError);
    expect(Object.keys((err as FactsUnavailableError).failed)).toEqual([read]);
    expect((err as FactsUnavailableError).failed[read]).toMatchObject({ code: "57014" });
    expect(peek).not.toHaveBeenCalled();
  });
});
