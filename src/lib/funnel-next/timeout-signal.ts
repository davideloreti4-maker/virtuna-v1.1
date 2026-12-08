/** How long a read of the funnel's facts (`GET /api/funnel/state`) may take before it counts as no answer. */
export const FACTS_READ_TIMEOUT_MS = 5_000;

/** A signal that aborts after `ms`. `AbortSignal.timeout` is missing before Safari 16 (iOS 15 and older): there, the
 *  same timeout by hand. */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}
