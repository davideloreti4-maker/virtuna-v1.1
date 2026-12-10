// src/lib/engine/qwen/retrying-fetch.ts
/**
 * One retry for a DashScope call the provider turned away (429 rate limit, 5xx), placed UNDER the
 * metering fetch so a refused first try is never billed or metered (the provider does not bill it) and
 * the retried call is metered once. Owner 2026-12-10 (spec Part 1 §3.2): one retry policy in the client;
 * the OpenAI SDK's own retries stay off (maxRetries: 0) so this is the only one.
 *
 * Retries once, never twice: a second refusal is returned to the caller, whose own error path
 * (honest error, uncharged run) takes over. Never retries a 4xx other than 429 (the request is wrong,
 * a retry cannot fix it), a call the caller has aborted, or a thrown network error (it propagates).
 * The first body is dropped only once the retry is certain: a caller that aborts during the wait gets
 * the first refusal whole, so the SDK's error still carries the provider's message.
 */
const RETRY_STATUS = (s: number): boolean => s === 429 || s >= 500;
const JITTER_MS = 400;

export interface RetryingFetchOptions {
  base?: typeof fetch;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function retryingFetch({ base = fetch, delayMs = 800, sleep = defaultSleep }: RetryingFetchOptions = {}): typeof fetch {
  return async (input, init) => {
    const first = await base(input, init);
    if (!RETRY_STATUS(first.status) || init?.signal?.aborted) return first;
    await sleep(delayMs + Math.floor(Math.random() * JITTER_MS));
    if (init?.signal?.aborted) return first;
    void first.body?.cancel().catch(() => {});
    return base(input, init);
  };
}
