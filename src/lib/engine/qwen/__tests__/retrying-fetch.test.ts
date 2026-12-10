// src/lib/engine/qwen/__tests__/retrying-fetch.test.ts
import { describe, expect, it, vi } from "vitest";
import { retryingFetch } from "../retrying-fetch";

const ok = () => new Response("{}", { status: 200 });
const status = (s: number) => new Response("{}", { status: s });
const noSleep = async () => {};

describe("retryingFetch", () => {
  it("passes a success straight through with one call", async () => {
    const base = vi.fn(async () => ok());
    const res = await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it.each([429, 500, 502, 503])("retries once after a %i", async (s) => {
    const base = vi.fn().mockResolvedValueOnce(status(s)).mockResolvedValueOnce(ok());
    const res = await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("returns the second failure without a third try", async () => {
    const base = vi.fn().mockResolvedValue(status(503));
    const res = await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(res.status).toBe(503);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 404])("does not retry a %i", async (s) => {
    const base = vi.fn().mockResolvedValue(status(s));
    await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("does not retry when the caller has aborted", async () => {
    const ac = new AbortController();
    const base = vi.fn(async () => {
      ac.abort();
      return status(503);
    });
    await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}", signal: ac.signal });
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("returns the first refusal with its body readable when the caller aborts during the wait", async () => {
    const ac = new AbortController();
    const sleep = vi.fn(async () => ac.abort());
    const base = vi.fn(async () => new Response('{"error":{"message":"rate limited"}}', { status: 429 }));
    const res = await retryingFetch({ base, sleep })("https://x/chat/completions", { method: "POST", body: "{}", signal: ac.signal });
    expect(base).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(429);
    // The SDK builds its error from this body; a cancelled body would give it "Body is unusable".
    expect(await res.text()).toBe('{"error":{"message":"rate limited"}}');
  });

  it("does not retry a thrown network error", async () => {
    const base = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" }),
    ).rejects.toThrow("fetch failed");
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("waits between the two tries", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const base = vi.fn().mockResolvedValueOnce(status(429)).mockResolvedValueOnce(ok());
    await retryingFetch({ base, sleep, delayMs: 800 })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(sleep).toHaveBeenCalledTimes(1);
    const waited = sleep.mock.calls[0]![0];
    expect(waited).toBeGreaterThanOrEqual(800);
    expect(waited).toBeLessThan(1200);
  });
});
