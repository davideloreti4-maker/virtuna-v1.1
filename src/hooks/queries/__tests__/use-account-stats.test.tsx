// @vitest-environment happy-dom
/**
 * useAccountStats: the stats line's query sits under the profile's key, so every audience pick (each invalidates
 * `queryKeys.profile.current()`) reads the new account's figures with no call of its own; off, it asks nothing.
 * useRefreshStaleStats: stale figures ask the server to read the account again, once per account per browser session
 * (sessionStorage), then the profile key (and the figures under it) is read again.
 * Stand-in: `fetch`; the QueryClient and the browser's sessionStorage (happy-dom) are real. Made-up handles only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";

import { accountStatsKey, refreshAskedKey, useAccountStats, useRefreshStaleStats, type AccountStats } from "@/hooks/queries/use-account-stats";
import { queryKeys } from "@/lib/queries/query-keys";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const stats = (handle: string, followers: number): AccountStats => ({
  accountId: `acct-${handle}`,
  platform: "tiktok",
  handle,
  followers,
  avgViews: 38_000,
  engagement: 0.061,
  countedOn: "2026-12-11",
  stale: false,
});

let answers: Array<() => Response>;

beforeEach(() => {
  answers = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => (answers.shift() ?? (() => json({ stats: null })))()),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function hook(enabled?: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useAccountStats(enabled === undefined ? undefined : { enabled }), { wrapper });
  return { result, client };
}

describe("useAccountStats", () => {
  it("its key is the profile's with \"stats\" after it", () => {
    expect(accountStatsKey()).toEqual(["profile", "current", "stats"]);
    expect(accountStatsKey().slice(0, 2)).toEqual([...queryKeys.profile.current()]);
  });

  it("reads GET /api/account-stats, and an audience pick (the profile key invalidated) reads it again", async () => {
    answers.push(() => json({ stats: stats("nia.tests", 12_400) }), () => json({ stats: stats("nia.cooks", 820) }));
    const { result, client } = hook();
    await waitFor(() => expect(result.current.data?.handle).toBe("nia.tests"));
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual(["/api/account-stats"]);

    await act(() => client.invalidateQueries({ queryKey: queryKeys.profile.current() }));
    await waitFor(() => expect(result.current.data?.handle).toBe("nia.cooks"));
    expect(result.current.data?.followers).toBe(820);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("no line to draw: null", async () => {
    answers.push(() => json({ stats: null }));
    const { result } = hook();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("a refused read is an error, not figures", async () => {
    answers.push(() => json({ error: "unauthorized" }, 401));
    const { result } = hook();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it("off: asks nothing, and a pick does not wake it", async () => {
    const { result, client } = hook(false);
    await act(() => client.invalidateQueries({ queryKey: queryKeys.profile.current() }));
    expect(result.current.fetchStatus).toBe("idle");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("useRefreshStaleStats", () => {
  let refresh: () => Response;

  beforeEach(() => {
    sessionStorage.clear();
    refresh = () => json({ refreshed: true, stats: stats("nia.tests", 13_100) });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => (String(input) === "/api/account-stats/refresh" ? refresh() : json({ stats: null }))),
    );
  });

  const refreshCalls = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === "/api/account-stats/refresh");

  function mount(initial: AccountStats | null, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
    const invalidated = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const view = renderHook(({ s }: { s: AccountStats | null }) => useRefreshStaleStats(s), { wrapper, initialProps: { s: initial } });
    return { ...view, client, invalidated };
  }

  const stale = (handle: string, accountId = `acct-${handle}`): AccountStats => ({ ...stats(handle, 12_400), accountId, stale: true });

  it("fresh figures, or none: nothing asked", async () => {
    mount(stats("nia.tests", 12_400));
    mount(null);
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stale: one POST (JSON, as the CSRF guard wants), then the profile key is read again", async () => {
    const { invalidated } = mount(stale("nia.tests"));
    await waitFor(() => expect(invalidated).toHaveBeenCalledWith({ queryKey: queryKeys.profile.current() }));
    expect(refreshCalls()).toHaveLength(1);
    expect(refreshCalls()[0]![1]).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(sessionStorage.getItem(refreshAskedKey("acct-nia.tests"))).not.toBeNull();
  });

  it("once per account per session: re-renders, a remount and a second Home do not ask again; another account does", async () => {
    const first = mount(stale("nia.tests"));
    await waitFor(() => expect(refreshCalls()).toHaveLength(1));
    first.rerender({ s: { ...stale("nia.tests"), followers: 12_401 } });
    first.unmount();
    mount(stale("nia.tests"));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(refreshCalls()).toHaveLength(1);

    mount(stale("nia.cooks"));
    await waitFor(() => expect(refreshCalls()).toHaveLength(2));
  });

  it("no account any more (204) or a refused call: nothing read again", async () => {
    refresh = () => new Response(null, { status: 204 });
    const gone = mount(stale("nia.tests"));
    await waitFor(() => expect(refreshCalls()).toHaveLength(1));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(gone.invalidated).not.toHaveBeenCalled();

    refresh = () => json({ error: "unauthorized" }, 401);
    const refused = mount(stale("nia.cooks"));
    await waitFor(() => expect(refreshCalls()).toHaveLength(2));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(refused.invalidated).not.toHaveBeenCalled();
  });
});
