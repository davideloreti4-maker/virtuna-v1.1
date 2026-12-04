/** @vitest-environment happy-dom */
/**
 * useSubscription maps `billing` and `trialAvailable` from GET /api/subscription, with safe defaults
 * for an older answer that has neither: "monthly", and no trial on offer (never promise the $1 the
 * server did not confirm). Real: the hook. Stood in for: `fetch`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

import { useSubscription } from "../use-subscription";

function answer(json: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(json), { status: 200 }))
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useSubscription — billing and trialAvailable", () => {
  it("reads both from the answer", async () => {
    answer({ tier: "starter", status: "active", billing: "annual", trialAvailable: false });
    const { result } = renderHook(() => useSubscription());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.billing).toBe("annual");
    expect(result.current.trialAvailable).toBe(false);
  });

  it("an answer that offers the trial", async () => {
    answer({ tier: "free", status: "active", billing: "monthly", trialAvailable: true });
    const { result } = renderHook(() => useSubscription());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.billing).toBe("monthly");
    expect(result.current.trialAvailable).toBe(true);
  });

  it("an answer without them: monthly, and no trial on offer", async () => {
    answer({ tier: "free", status: "active" });
    const { result } = renderHook(() => useSubscription());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.billing).toBe("monthly");
    expect(result.current.trialAvailable).toBe(false);
  });

  it("before the first answer: the same defaults", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const { result } = renderHook(() => useSubscription());
    expect(result.current.billing).toBe("monthly");
    expect(result.current.trialAvailable).toBe(false);
    expect(result.current.annualAvailable).toBe(false);
  });

  it("annualAvailable: true only when the server says so", async () => {
    answer({ tier: "free", status: "active", annualAvailable: true });
    const first = renderHook(() => useSubscription());
    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    expect(first.result.current.annualAvailable).toBe(true);

    answer({ tier: "free", status: "active" });
    const second = renderHook(() => useSubscription());
    await waitFor(() => expect(second.result.current.isLoading).toBe(false));
    expect(second.result.current.annualAvailable).toBe(false);
  });
});
