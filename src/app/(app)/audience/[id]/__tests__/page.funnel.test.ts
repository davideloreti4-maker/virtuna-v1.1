/**
 * /audience/[id] under the handle-first funnel (Task 15: the reveal and the cards after paying). The flag is a
 * build-time constant, so each case loads the page fresh (as page.test.ts does). Stand-ins at the I/O edges: the
 * session client and its table reads (`@/lib/supabase/server`), Next's request cookies and headers (`next/headers`),
 * and, as in page.test.ts, the page's own audience read (`readAudiencePage`, many tables), whose answer each case
 * sets. The switch (`isFunnelOn`) and the facts (`loadServerFacts`) are real.
 *
 * - An audience, for an anonymous visitor or with ?funnel, the switch on for this browser: the funnel's page, with the
 *   server's facts and the read as it is, keyed by the audience.
 * - Otherwise (signed in without ?funnel, the switch off, General or a preset, a failed read, the old look): the
 *   page exactly as before, and no funnel read.
 * - A facts read that fails (`FactsUnavailableError`): the page as before, logged, never the error boundary. Any
 *   other error is not swallowed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";
import type { AudienceRead } from "@/lib/audience-next/audience-model";

vi.setConfig({ testTimeout: 60_000 });

const USER_ID = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
/** The facts' tables: the funnel's reads. */
const FUNNEL_TABLES = ["user_subscriptions", "audiences", "analysis_results"] as const;
const OWN: AudienceRead = { kind: "audience", pushed: true, page: DEV_PAGES.own.page };

let user: { id: string; is_anonymous?: boolean } | null;
let served: AudienceRead;
let failing: string | null;
let throwing: Error | null;
let cookieOn: boolean;
const reads: string[] = [];
const funnelReads = () => reads.filter((t) => (FUNNEL_TABLES as readonly string[]).includes(t));
const readAudiencePage = vi.fn(async (..._args: unknown[]) => served);

/** Supabase as a table-keyed stub: every chain resolves to no rows, or to an error for `failing` (supabase-js
 *  returns errors, it does not throw); `throwing` makes `from` itself throw (a bug, not a failed read). */
function client() {
  return {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from(table: string) {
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
  user = { id: USER_ID, is_anonymous: true };
  served = OWN;
  failing = null;
  throwing = null;
  cookieOn = true;
  reads.length = 0;
  readAudiencePage.mockClear();
  // Without Upstash the free-build bucket fails open, and says so.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("FUNNEL_V2", "preview");
  // The free-build gate's own reads are not this test's (it fails open either way).
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "false");
});

async function load(newLook = true) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: newLook }));
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client() }));
  vi.doMock("@/lib/audience-next/read-audience-page", () => ({ readAudiencePage }));
  vi.doMock("next/headers", () => ({
    cookies: async () => ({ get: (name: string) => (name === "funnel_v2" && cookieOn ? { name, value: "1" } : undefined) }),
    headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
  }));
  vi.doMock("next/navigation", async (actual) => ({
    ...(await actual<typeof import("next/navigation")>()),
    useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {}, prefetch() {} }),
    usePathname: () => "/audience/aud-1",
  }));
  const page = await import("../page");
  return {
    Page: page.default,
    ToastProvider: (await import("@/components/ui/toast")).ToastProvider,
    AudienceNext: (await import("@/components/audience-next/audience-next")).AudienceNext,
    FunnelAudience: (await import("@/components/funnel-next/funnel-audience")).FunnelAudience,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("@/lib/audience-next/read-audience-page");
  vi.doUnmock("next/headers");
  vi.doUnmock("next/navigation");
  vi.resetModules();
  vi.restoreAllMocks();
});

type El = ReactElement<{ facts?: unknown; read?: unknown }>;
const props = (query: Record<string, string> = {}) => ({ params: Promise.resolve({ id: "aud-1" }), searchParams: Promise.resolve(query) });

describe("/audience/[id] in the funnel", () => {
  it.each([
    ["an anonymous visitor, no ?funnel", {}, true],
    ["an anonymous visitor, ?funnel=1", { funnel: "1" }, true],
    ["Whop's return (?funnel=paid)", { funnel: "paid", status: "succeeded" }, true],
    ["a signed-in visitor with ?funnel=1", { funnel: "1" }, false],
  ] as const)("%s: the funnel's page, with the server's facts and the read as it is", async (_case, query, anonymous) => {
    user = { id: USER_ID, is_anonymous: anonymous };
    const { Page, FunnelAudience } = await load();
    const el = (await Page(props(query))) as El;
    expect(el.type).toBe(FunnelAudience);
    expect(el.key).toBe(DEV_PAGES.own.page.id);
    expect(el.props.read).toBe(OWN);
    expect(el.props.facts).toEqual({ userId: USER_ID, anonymous, hasPlan: false, audience: null, latestResult: null, freeBuild: "free" });
    expect(funnelReads().sort()).toEqual([...FUNNEL_TABLES].sort());
  });

  it("an anonymous visitor without a plan: the server's HTML carries the lock from the first byte (blur, inert), no card yet", async () => {
    const { Page, ToastProvider } = await load();
    const el = (await Page(props())) as El;
    const client = new QueryClient();
    const html = renderToString(createElement(QueryClientProvider, { client }, createElement(ToastProvider, null, el)));
    for (const name of ["figures", "groups", "texts", "videos"]) {
      expect(html).toMatch(new RegExp(`<div data-block="${name}"[^>]* style="filter:blur\\(8px\\)" inert="" aria-hidden="true">`));
    }
    expect(html).not.toContain("data-locked-card");
    expect(html).not.toContain('data-block="actions"');
  });

  it.each([
    ["a signed-in visitor without ?funnel", {}, () => {
      user = { id: USER_ID, is_anonymous: false };
    }],
    ["the funnel off (FUNNEL_V2 off)", { funnel: "1" }, () => {
      vi.stubEnv("FUNNEL_V2", "off");
    }],
    ["previewed elsewhere, not in this browser", { funnel: "1" }, () => {
      cookieOn = false;
    }],
    ["General or a preset (no audience of their own)", { funnel: "1" }, () => {
      served = { kind: "none", pushed: true };
    }],
    ["a failed read", { funnel: "1" }, () => {
      served = { kind: "failed", pushed: true };
    }],
  ] as const)("%s: the page exactly as before, no funnel read", async (_case, query: Record<string, string>, given: () => void) => {
    given();
    const { Page, AudienceNext } = await load();
    const el = (await Page(props(query))) as El;
    expect(el.type).toBe(AudienceNext);
    expect(el.props.read).toBe(served);
    expect(el.key).toBe(served.kind === "audience" ? served.page.id : served.kind);
    expect(funnelReads()).toEqual([]);
  });

  it("under the old look: the old page, no funnel read", async () => {
    const { Page, AudienceNext, FunnelAudience } = await load(false);
    const el = (await Page(props({ funnel: "1" }))) as El;
    expect(el.type).not.toBe(FunnelAudience);
    expect(el.type).not.toBe(AudienceNext);
    expect(reads).not.toContain("user_subscriptions");
    expect(readAudiencePage).not.toHaveBeenCalled();
  });

  it.each(["user_subscriptions", "audiences", "analysis_results"] as const)(
    "a %s read that fails: the page as before, logged, never the error boundary",
    async (table) => {
      failing = table;
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const { Page, AudienceNext } = await load();
      const el = (await Page(props({ funnel: "1" }))) as El;
      expect(el.type).toBe(AudienceNext);
      expect(el.props.read).toBe(OWN);
      const which = table === "user_subscriptions" ? "subscription" : table === "audiences" ? "audience" : "result";
      expect(logged).toHaveBeenCalledWith(expect.stringContaining("[funnel] facts unavailable"), expect.objectContaining({ [which]: expect.anything() }));
    },
  );

  it("any other error is not swallowed", async () => {
    throwing = new TypeError("supabase.from is not a function");
    const { Page } = await load();
    await expect(Page(props({ funnel: "1" }))).rejects.toThrow("supabase.from is not a function");
  });
});
