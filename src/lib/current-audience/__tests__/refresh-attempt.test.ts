/**
 * claimRefreshAttempt: the once-a-day mark on an account's refresh. Stood in for: the Upstash store, as an in-memory
 * map that keeps SET's NX rule (and one that throws). Real: the mark's logic and its fail-open answers.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { REFRESH_ATTEMPT_TTL_S, claimRefreshAttempt, refreshAttemptKey, type AttemptStore } from "../refresh-attempt";

function memoryStore() {
  const keys = new Map<string, number>();
  const store: AttemptStore = {
    async set(key, _value, opts) {
      if (opts.nx && keys.has(key)) return null;
      keys.set(key, opts.ex);
      return "OK";
    },
  };
  return { store, keys };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("claimRefreshAttempt", () => {
  it("the first attempt claims the account's mark for a day; the next is taken; another account is its own", async () => {
    const { store, keys } = memoryStore();
    expect(await claimRefreshAttempt("acct-1", store)).toBe("claimed");
    expect(keys.get(refreshAttemptKey("acct-1"))).toBe(REFRESH_ATTEMPT_TTL_S);
    expect(REFRESH_ATTEMPT_TTL_S).toBe(86_400);
    expect(await claimRefreshAttempt("acct-1", store)).toBe("taken");
    expect(await claimRefreshAttempt("acct-2", store)).toBe("claimed");
  });

  it("no store configured: open (the attempt goes on)", async () => {
    expect(await claimRefreshAttempt("acct-1", null)).toBe("open");
  });

  it("the store unreachable: open, and it says so in the log", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const down: AttemptStore = {
      set: async () => {
        throw new Error("fetch failed");
      },
    };
    expect(await claimRefreshAttempt("acct-1", down)).toBe("open");
    expect(String(logged.mock.calls[0])).toContain("failing open");
  });
});
