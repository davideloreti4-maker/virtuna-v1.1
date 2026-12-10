// src/lib/engine/qwen/retrying-fetch.ts
/**
 * One retry for a DashScope call the provider turned away (429 rate limit, 5xx), placed UNDER the
 * metering fetch so a refused first try is never billed or metered (the provider does not bill it) and
 * the retried call is metered once. Owner 2026-12-10 (spec Part 1 §3.2): one retry policy in the client;
 * the OpenAI SDK's own retries stay off (maxRetries: 0) so this is the only one in the client.
 *
 * - A 429 or 5xx is sent again once, after `delayMs` plus up to 400 ms jitter; the second response is
 *   returned whatever it is (a second refusal goes to the caller's own error path).
 * - Any other status (a 4xx other than 429 cannot be fixed by sending it again) is returned as is.
 * - Already aborted when the refusal arrives: returned as is, no wait, no retry.
 * - Aborted during the wait: the first body is dropped and the call throws the signal's reason.
 * - A body that cannot be sent twice (a `Request` input, or a non-string body such as a stream): the
 *   refusal is returned as is. The SDK sends a URL string and a JSON string, so this is only a guard.
 * - A thrown network error is never retried; it propagates.
 */
const RETRY_STATUS = (s: number): boolean => s === 429 || s >= 500;
const JITTER_MS = 400;

export interface RetryingFetchOptions {
  base?: typeof fetch;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const repeatable = (input: Parameters<typeof fetch>[0], init: RequestInit | undefined): boolean =>
  (typeof input === "string" || input instanceof URL) && (init?.body == null || typeof init.body === "string");

export function retryingFetch({ base = fetch, delayMs = 800, sleep = defaultSleep }: RetryingFetchOptions = {}): typeof fetch {
  return async (input, init) => {
    const first = await base(input, init);
    if (!RETRY_STATUS(first.status) || init?.signal?.aborted || !repeatable(input, init)) return first;
    void first.body?.cancel().catch(() => {});
    await sleep(delayMs + Math.floor(Math.random() * JITTER_MS));
    if (init?.signal?.aborted) {
      throw init.signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
    }
    return base(input, init);
  };
}
