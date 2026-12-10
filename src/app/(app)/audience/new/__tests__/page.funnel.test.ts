/**
 * /audience/new?funnel=1, the handle-first funnel's build page (Task 14). The flag is a build-time constant, so each
 * case loads the page fresh (as page.test.ts does). Stand-ins at the I/O edges only: the session client and its
 * table reads (`@/lib/supabase/server`), Next's request cookies and headers (`next/headers`), and the read the old
 * page makes (`resolveUserAudience`). The switch (`isFunnelOn`) and the facts (`loadServerFacts`) are real.
 *
 * - With ?funnel, the switch on for this browser and a session: the flow, with the server's facts, on the build place.
 * - Without ?funnel, with the switch off, signed out, or under the old look: the page exactly as before.
 * - A facts read that fails (`FactsUnavailableError`): the page as before, never the error boundary. Any other
 *   error is not swallowed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

import { GENERAL_AUDIENCE } from "@/lib/audience/audience-repo";

vi.setConfig({ testTimeout: 60_000 });

/** The facts' tables: the funnel's reads. Any other read the page makes (Instagram parity PR1's `ownPlatform()` reads
 *  `connected_accounts` through the same client) is not the funnel's. */
const FUNNEL_TABLES = ["user_subscriptions", "audiences", "analysis_results"] as const;
type Table = (typeof FUNNEL_TABLES)[number] | "connected_accounts";
const funnelReads = () => reads.filter((t) => (FUNNEL_TABLES as readonly string[]).includes(t));
let user: { id: string; is_anonymous?: boolean } | null;
let failing: Table | null;
let throwing: Error | null;
let cookieOn: boolean;
let warned: ReturnType<typeof vi.spyOn>;
const reads: Table[] = [];

/** Supabase as a table-keyed stub: every chain resolves to no rows, or to an error for `failing` (supabase-js
 *  returns errors, it does not throw); `throwing` makes `from` itself throw (a bug, not a failed read). */
function client() {
  return {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from(table: Table) {
      if (throwing) throw throwing;
      reads.push(table);
      const error = table === failing ? { code: "57014", message: "canceling statement due to statement timeout" } : null;
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: null, error });
      chain.then = (ok: (v: unknown) => void) => ok({ data: error ? null : [], error, count: 0 });
      return chain;
    },
  };
}

beforeEach(() => {
  user = { id: "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a", is_anonymous: true };
  failing = null;
  throwing = null;
  cookieOn = true;
  reads.length = 0;
  // Without Upstash the free-build bucket fails open, and says so once per load (asserted below).
  warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("FUNNEL_V2", "preview");
  // The free-build gate's own reads are not this test's (it fails open either way).
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "false");
});

/** `planMove`: v2's switch for the plan move (`PLAN_MOVE_READY`, off: only funnel v3's webhook writes the buyer email)
 *  turned on; off, the module's own value. */
async function load(newLook = true, planMove = false) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: newLook }));
  if (planMove) {
    vi.doMock("@/lib/funnel-next/restore", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/funnel-next/restore")>()),
      PLAN_MOVE_READY: true,
    }));
  }
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client() }));
  vi.doMock("next/headers", () => ({
    cookies: async () => ({ get: (name: string) => (name === "funnel_v2" && cookieOn ? { name, value: "1" } : undefined) }),
    headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
  }));
  // The old page's own read, made through the same client and reading another table (as PR1's ownPlatform() does):
  // it must not count as a funnel read.
  vi.doMock("@/lib/audience/resolve-user-audience", () => ({
    resolveUserAudience: async (sb: { from(table: string): { select(columns: string): { eq(column: string, value: string): PromiseLike<unknown> } } }) => {
      await sb.from("connected_accounts").select("*").eq("user_id", "x");
      return GENERAL_AUDIENCE;
    },
  }));
  const page = await import("../page");
  return {
    Page: page.default,
    FunnelFlow: (await import("@/components/funnel-next/funnel-flow")).FunnelFlow,
    FunnelRestore: (await import("@/components/funnel-next/funnel-restore")).FunnelRestore,
    NewAudienceNext: (await import("@/components/audience-next/new-audience-next")).NewAudienceNext,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("next/headers");
  vi.doUnmock("@/lib/audience/resolve-user-audience");
  vi.doUnmock("@/lib/funnel-next/restore");
  vi.resetModules();
  vi.restoreAllMocks();
});

type El = ReactElement<{ facts?: unknown; place?: unknown; initialDoor?: unknown }>;
const search = (params: Record<string, string>) => ({ searchParams: Promise.resolve(params) });

describe("/audience/new?funnel", () => {
  it.each(["1", "paid"])("?funnel=%s, the funnel on, a session: the flow on the build place, with the server's facts", async (funnel) => {
    const { Page, FunnelFlow } = await load();
    const el = (await Page(search({ funnel }))) as El;
    expect(el.type).toBe(FunnelFlow);
    expect(el.props.place).toEqual({ kind: "build" });
    expect(el.props.facts).toEqual({
      userId: "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a", anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free",
    });
    expect(funnelReads().sort()).toEqual([...FUNNEL_TABLES].sort());
    expect(warned).toHaveBeenCalledWith(expect.stringContaining("[rate-limit] UPSTASH_REDIS_REST_URL"));
  });

  it.each([
    ["no ?funnel", {}, () => {}],
    ["the funnel off (FUNNEL_V2 off)", { funnel: "1" }, () => {
      vi.stubEnv("FUNNEL_V2", "off");
    }],
    ["previewed elsewhere, not in this browser", { funnel: "1" }, () => {
      cookieOn = false;
    }],
    ["signed out", { funnel: "1" }, () => {
      user = null;
    }],
  ] as const)("%s: the page exactly as before, no funnel read", async (_case, params: Record<string, string>, given: () => void) => {
    given();
    const { Page, NewAudienceNext } = await load();
    const el = (await Page(search(params))) as El;
    expect(el.type).toBe(NewAudienceNext);
    expect(el.props.initialDoor).toBe("own");
    expect(funnelReads()).toEqual([]);
  });

  it("another read the page makes is not a funnel read (the stub sees it)", async () => {
    const { Page } = await load();
    await Page(search({}));
    // The page's other reads may grow (Instagram parity PR1 reads connected_accounts again): the stub sees them, and
    // none of them is a funnel read.
    expect(reads).toContain("connected_accounts");
    expect(funnelReads()).toEqual([]);
  });

  it("under the old look: the old page, no funnel read", async () => {
    const { Page, FunnelFlow, NewAudienceNext } = await load(false);
    const el = (await Page(search({ funnel: "1" }))) as El;
    expect(el.type).not.toBe(FunnelFlow);
    expect(el.type).not.toBe(NewAudienceNext);
    expect(funnelReads()).toEqual([]);
  });

  it.each(["user_subscriptions", "audiences", "analysis_results"] as const)(
    "a %s read that fails: the page as before, logged, never the error boundary",
    async (table) => {
      failing = table;
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const { Page, NewAudienceNext } = await load();
      const el = (await Page(search({ funnel: "1" }))) as El;
      expect(el.type).toBe(NewAudienceNext);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining("[funnel] facts unavailable"), expect.objectContaining({ [table === "user_subscriptions" ? "subscription" : table === "audiences" ? "audience" : "result"]: expect.anything() }));
    },
  );

  it("any other error is not swallowed", async () => {
    throwing = new TypeError("supabase.from is not a function");
    const { Page } = await load();
    await expect(Page(search({ funnel: "1" }))).rejects.toThrow("supabase.from is not a function");
  });
});

describe("/audience/new?funnel=restore ('Already paid? Sign in', signed in)", () => {
  it("v2's plan move off (as it ships: v2 never writes the buyer email): the funnel's build page, as for any ?funnel", async () => {
    user = { id: "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a", is_anonymous: false };
    const { Page, FunnelFlow } = await load();
    const el = (await Page(search({ funnel: "restore" }))) as El;
    expect(el.type).toBe(FunnelFlow);
    expect(el.props.place).toEqual({ kind: "build" });
  });
  it("the plan move on, signed in to an account: the restore page, no funnel facts read", async () => {
    user = { id: "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a", is_anonymous: false };
    const { Page, FunnelRestore } = await load(true, true);
    const el = (await Page(search({ funnel: "restore" }))) as El;
    expect(el.type).toBe(FunnelRestore);
    expect(funnelReads()).toEqual([]);
  });
  it("the plan move on, an anonymous session (the route refuses it): not the restore page; the funnel as for any ?funnel", async () => {
    const { Page, FunnelFlow } = await load(true, true);
    const el = (await Page(search({ funnel: "restore" }))) as El;
    expect(el.type).toBe(FunnelFlow);
  });
  it("the plan move on, the funnel off for this browser: the page exactly as before", async () => {
    user = { id: "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a", is_anonymous: false };
    cookieOn = false;
    const { Page, NewAudienceNext } = await load(true, true);
    const el = (await Page(search({ funnel: "restore" }))) as El;
    expect(el.type).toBe(NewAudienceNext);
    expect(funnelReads()).toEqual([]);
  });
});
