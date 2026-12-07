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

type Table = "user_subscriptions" | "audiences" | "analysis_results";
let user: { id: string; is_anonymous?: boolean } | null;
let failing: Table | null;
let throwing: Error | null;
let cookieOn: boolean;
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
  vi.stubEnv("FUNNEL_V2", "preview");
  // The free-build gate's own reads are not this test's (it fails open either way).
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "false");
});

async function load(newLook = true) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: newLook }));
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client() }));
  vi.doMock("next/headers", () => ({
    cookies: async () => ({ get: (name: string) => (name === "funnel_v2" && cookieOn ? { name, value: "1" } : undefined) }),
    headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
  }));
  vi.doMock("@/lib/audience/resolve-user-audience", () => ({ resolveUserAudience: async () => GENERAL_AUDIENCE }));
  const page = await import("../page");
  return {
    Page: page.default,
    FunnelFlow: (await import("@/components/funnel-next/funnel-flow")).FunnelFlow,
    NewAudienceNext: (await import("@/components/audience-next/new-audience-next")).NewAudienceNext,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("next/headers");
  vi.doUnmock("@/lib/audience/resolve-user-audience");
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
    expect(reads).toEqual([]);
  });

  it("under the old look: the old page, no funnel read", async () => {
    const { Page, FunnelFlow, NewAudienceNext } = await load(false);
    const el = (await Page(search({ funnel: "1" }))) as El;
    expect(el.type).not.toBe(FunnelFlow);
    expect(el.type).not.toBe(NewAudienceNext);
    expect(reads).toEqual([]);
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
