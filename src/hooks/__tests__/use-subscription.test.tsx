/** @vitest-environment happy-dom */

/**
 * useSubscription — one `GET /api/subscription` for every part of a page that asks at the same moment.
 * 2026-12-04: the sidebar (or the phone's drawer), the composer, the credit-wall listener and Settings
 * each sent their own, 2-3 identical requests per page; Settings on a phone held its Plan card empty
 * until the slowest answered. Real: the hook. Stand-in: `fetch` (the network), answered by hand so a
 * test decides when each request lands.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import { useSubscription } from "../use-subscription";

interface Pending {
  url: string;
  answer(body: Record<string, unknown>, status?: number): void;
}

let pending: Pending[] = [];
const fetchMock = vi.fn((input: RequestInfo | URL) => {
  const url = String(input);
  return new Promise<Response>((resolve) => {
    pending.push({
      url,
      answer: (body, status = 200) =>
        resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })),
    });
  });
});

const PRO = { tier: "pro", status: "active", isTrial: false, trialUsed: true, usage: null };
const CREATOR = { tier: "creator", status: "active", isTrial: false, trialUsed: true, usage: null };

/** Answers every request still out with `body`, and lets the hooks take it. */
async function answerAll(body: Record<string, unknown>, status = 200) {
  const out = pending;
  pending = [];
  await act(async () => {
    for (const p of out) p.answer(body, status);
  });
}

beforeEach(() => {
  pending = [];
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(async () => {
  // Nothing left out for the next test to join.
  await answerAll(PRO);
  vi.unstubAllGlobals();
});

describe("useSubscription — one request for a page", () => {
  it("hooks mounted together send one request, and each reads its answer", async () => {
    const a = renderHook(() => useSubscription());
    const b = renderHook(() => useSubscription());
    const c = renderHook(() => useSubscription());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(pending[0]!.url).toBe("/api/subscription");

    await answerAll(PRO);
    for (const hook of [a, b, c]) {
      expect(hook.result.current.tier).toBe("pro");
      expect(hook.result.current.isLoading).toBe(false);
    }
  });

  it("a hook mounted once the request is in asks again (as fresh as before)", async () => {
    const first = renderHook(() => useSubscription());
    await answerAll(PRO);
    expect(first.result.current.tier).toBe("pro");

    const later = renderHook(() => useSubscription());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await answerAll(CREATOR);
    expect(later.result.current.tier).toBe("creator");
  });

  it("a refetch (after a payment or a spend) never joins a request already out: it sends its own", async () => {
    const a = renderHook(() => useSubscription());
    const b = renderHook(() => useSubscription());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    let refetched: Promise<void> | undefined;
    act(() => {
      refetched = b.result.current.refetch();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // The older answer lands first, the refetch's after it: b ends on the newer.
    const [older, newer] = pending;
    pending = [];
    await act(async () => {
      older!.answer(PRO);
      newer!.answer(CREATOR);
      await refetched;
    });
    expect(a.result.current.tier).toBe("pro");
    expect(b.result.current.tier).toBe("creator");
  });

  it("a shared request that fails says so to every hook on it; the next mount asks again", async () => {
    const a = renderHook(() => useSubscription());
    const b = renderHook(() => useSubscription());
    await answerAll({ error: "x" }, 500);
    expect(a.result.current.error).toBe("Failed to fetch subscription");
    expect(b.result.current.error).toBe("Failed to fetch subscription");
    expect(a.result.current.tier).toBe("free");

    const again = renderHook(() => useSubscription());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await answerAll(PRO);
    await waitFor(() => expect(again.result.current.tier).toBe("pro"));
    expect(again.result.current.error).toBeNull();
  });
});
