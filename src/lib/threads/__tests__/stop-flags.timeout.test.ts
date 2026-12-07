// src/lib/threads/__tests__/stop-flags.timeout.test.ts
//
// The REAL @upstash/redis client over a network that never answers. Only I/O is faked: `fetch`
// (settles only when its signal aborts, as the platform's does) and the clock. Kept apart from
// stop-flags.test.ts, which replaces the whole client, because this proves the installed client
// honours the abort signal stop-flags hands it.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { __resetStopFlagsForTests, readStopFlag, setStopFlag } from "../stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
  vi.stubEnv("UPSTASH_DISABLE_TELEMETRY", "1");
  __resetStopFlagsForTests();
  vi.useFakeTimers();
  // Node's AbortSignal.timeout runs on an internal clock that fake timers do not reach; drive the
  // same contract (abort with a TimeoutError after `ms`) from the faked setTimeout instead.
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")), ms);
    return c.signal;
  });
  fetchMock = vi.fn(
    (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        const signal = init?.signal;
        signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Advances the fake clock; returns whether `p` had settled at 999 ms and its value at 1000 ms. */
async function settleAtOneSecond<T>(p: Promise<T>): Promise<{ pendingAt999: boolean; value: T }> {
  let settled = false;
  void p.then(() => (settled = true));
  await vi.advanceTimersByTimeAsync(999);
  const pendingAt999 = !settled;
  await vi.advanceTimersByTimeAsync(1);
  return { pendingAt999, value: await p };
}

it("a read that never settles gives up after 1 s and says it cannot tell", async () => {
  const { pendingAt999, value } = await settleAtOneSecond(readStopFlag("u1", TURN));
  expect(pendingAt999).toBe(true);
  expect(value).toBe("unknown");
  expect(fetchMock).toHaveBeenCalledTimes(1); // an abort is final: no retry after the timeout
  expect(console.warn).toHaveBeenCalledWith(expect.stringMatching(/^\[stop-flags\] Upstash read failed/), expect.anything());
});

it("a write that never settles gives up after 1 s and reports it was not stored", async () => {
  const { pendingAt999, value } = await settleAtOneSecond(setStopFlag("u1", TURN));
  expect(pendingAt999).toBe(true);
  expect(value).toBe(false);
  expect(console.warn).toHaveBeenCalledWith(expect.stringMatching(/^\[stop-flags\] Upstash write failed/), expect.anything());
});
