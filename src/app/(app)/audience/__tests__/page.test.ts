/**
 * /audience under each build of the flag. The flag is a build-time constant, so each case loads the page
 * fresh with it set the way that build would have it (as Library's page test does). Stand-ins: the session
 * client (`@/lib/supabase/server`: it knows the user and nothing else, so any table read fails) and the new
 * page's one server read (`readAudiencePage`), whose answer each case sets.
 *
 * - Flag off: exactly as before: the old list page, its title, the old `?tab=account` redirect; the new read
 *   is never called.
 * - Flag on: the read's answer goes to the new screen as it is (keyed by the audience shown, so another
 *   audience is a fresh screen); a redirect is Next's; the address's `tab` and `account` reach the read.
 * - Signed out: nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";

import type { AudienceRead } from "@/lib/audience-next/audience-model";
import { overviewOf, type OverviewRead } from "@/lib/audience-next/overview-model";
import * as A from "@/lib/audience-next/__tests__/audiences";

vi.setConfig({ testTimeout: 60_000 });

let user: { id: string } | null = { id: "u-1" };
let served: AudienceRead = { kind: "none", pushed: false };
const readAudiencePage = vi.fn(async (..._args: unknown[]) => served);
let overview: OverviewRead = { kind: "none" };
const readOverview = vi.fn(async (..._args: unknown[]) => overview);
/** The session client the page makes: the read must be handed this one. */
const client = { auth: { getUser: async () => ({ data: { user } }) } };

async function load(flag: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: flag }));
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client }));
  vi.doMock("@/lib/audience-next/read-audience-page", () => ({ readAudiencePage }));
  vi.doMock("@/lib/audience-next/read-audience-roster", () => ({ readOverview }));
  const page = await import("../page");
  return {
    Page: page.default,
    metadata: page.metadata,
    AudienceNext: (await import("@/components/audience-next/audience-next")).AudienceNext,
    OverviewScreen: (await import("@/components/audience-next/overview-screen")).OverviewScreen,
    AudienceManager: (await import("@/components/audience/audience-manager")).AudienceManager,
  };
}

type Params = { tab?: string; account?: string };
const search = (params: Params = {}) => ({ searchParams: Promise.resolve(params) });
type Element = ReactElement<{ read?: unknown; accounts?: unknown }>;

/** What Next throws for redirect(): an error whose digest names the address. */
async function thrown(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "nothing thrown";
}

beforeEach(() => {
  user = { id: "u-1" };
  served = { kind: "none", pushed: false };
  overview = { kind: "none" };
  readAudiencePage.mockClear();
  readOverview.mockClear();
});

afterEach(() => {
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("@/lib/audience-next/read-audience-page");
  vi.doUnmock("@/lib/audience-next/read-audience-roster");
  vi.resetModules();
});

describe("/audience, flag off: as before", () => {
  it("renders the old list page; the new read is never called", async () => {
    const { Page, AudienceManager } = await load(false);
    const element = (await Page(search())) as Element;
    expect(isValidElement(element)).toBe(true);
    expect(element.type).toBe(AudienceManager);
    // The stand-in client reads no table: the accounts degrade to none, as before.
    expect(element.props.accounts).toEqual([]);
    expect(readAudiencePage).not.toHaveBeenCalled();
  });

  it("keeps the old ?tab=account redirect (no account: back to /audience); the new read is never called", async () => {
    const { Page } = await load(false);
    expect(await thrown(() => Page(search({ tab: "account", account: "acc-9" })))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience;/);
    expect(readAudiencePage).not.toHaveBeenCalled();
  });

  it("keeps its title", async () => {
    const { metadata } = await load(false);
    expect(metadata.title).toBe("Your audiences | Attila");
  });
});

describe("/audience, flag on: the new Audience", () => {
  it("the overview: the overview screen with what was read, through the session client", async () => {
    overview = { kind: "overview", overview: overviewOf([A.own()], [A.account()], null, new Date("2026-11-25T12:00:00Z")) };
    const { Page, OverviewScreen } = await load(true);
    const element = (await Page(search())) as ReactElement<{ state?: unknown }>;
    expect(element.type).toBe(OverviewScreen);
    expect(element.props.state).toBe(overview);
    expect(readOverview).toHaveBeenCalledWith(client, "u-1");
    expect(readAudiencePage).not.toHaveBeenCalled();
  });

  it("a failed read: the overview screen's failed state", async () => {
    overview = { kind: "failed" };
    const { Page, OverviewScreen } = await load(true);
    const element = (await Page(search())) as ReactElement<{ state?: unknown }>;
    expect(element.type).toBe(OverviewScreen);
    expect(element.props.state).toEqual({ kind: "failed" });
  });

  it("no audience of the creator's own: the audience page's invitation", async () => {
    overview = { kind: "none" };
    const { Page, AudienceNext } = await load(true);
    const element = (await Page(search())) as Element;
    expect(element.type).toBe(AudienceNext);
    expect(element.props.read).toEqual({ kind: "none", pushed: false });
  });

  it("the old ?tab=account address and its account reach the read", async () => {
    const { Page } = await load(true);
    await Page(search({ tab: "account", account: "acc-9" }));
    expect(readAudiencePage).toHaveBeenCalledWith(client, "u-1", { route: "account-tab", account: "acc-9" }, expect.any(Date));
  });

  it("a redirect from the read is Next's redirect to that address", async () => {
    served = { kind: "redirect", to: "/audience/aud-7" };
    const { Page } = await load(true);
    expect(await thrown(() => Page(search({ tab: "account" })))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience\/aud-7;/);
  });

  it("is titled Audience", async () => {
    const { metadata } = await load(true);
    expect(metadata.title).toBe("Audience | Attila");
  });

  it("signed out: nothing, and nothing read", async () => {
    user = null;
    const { Page } = await load(true);
    expect(await Page(search())).toBeNull();
    expect(readAudiencePage).not.toHaveBeenCalled();
    expect(readOverview).not.toHaveBeenCalled();
  });
});
