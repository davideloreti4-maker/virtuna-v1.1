/**
 * /audience/compare under each build of the flag. Stand-ins: the session client and the roster read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import type { CompareRead } from "@/lib/audience-next/compare-model";

vi.setConfig({ testTimeout: 60_000 });

let user: { id: string } | null = { id: "u-1" };
let served: CompareRead = { kind: "failed" };
const readCompare = vi.fn(async (..._args: unknown[]) => served);
const client = { auth: { getUser: async () => ({ data: { user } }) } };

async function load(flag: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: flag }));
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client }));
  vi.doMock("@/lib/audience-next/read-audience-roster", () => ({ readCompare }));
  const page = await import("../page");
  return { Page: page.default, CompareScreen: (await import("@/components/audience-next/compare-screen")).CompareScreen };
}
const search = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });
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
  served = { kind: "failed" };
  readCompare.mockClear();
});
afterEach(() => {
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("@/lib/audience-next/read-audience-roster");
  vi.resetModules();
});

describe("/audience/compare", () => {
  it("flag off: back to /audience, nothing read", async () => {
    const { Page } = await load(false);
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience;/);
    expect(readCompare).not.toHaveBeenCalled();
  });

  it("a canonicalising redirect replaces the address", async () => {
    served = { kind: "redirect", to: "/audience/compare?a=x&b=general" };
    const { Page } = await load(true);
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;replace;\/audience\/compare\?a=x&b=general;/);
    expect(readCompare).toHaveBeenCalledWith(client, "u-1", {});
  });

  it("the comparison: the screen with what was read", async () => {
    served = { kind: "compare", sides: [], pair: { a: "x", b: "general" }, invite: "creator" };
    const { Page, CompareScreen } = await load(true);
    const element = (await Page(search({ a: "x", b: "general" }))) as ReactElement<{ state?: unknown }>;
    expect(element.type).toBe(CompareScreen);
    expect(element.props.state).toBe(served);
  });

  it("signed out: nothing", async () => {
    user = null;
    const { Page } = await load(true);
    expect(await Page(search())).toBeNull();
  });
});
