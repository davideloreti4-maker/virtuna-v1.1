/**
 * "Monday 1:00 AM": when the weekly usage meter resets (or a trial ends), in the viewer's own time zone. Client-safe.
 *
 * The reset is never more than a week away (Monday 00:00 UTC, or the trial's end), so the day's name says which day.
 * `timeZone` is for tests; a browser passes none and reads its own. Null for no instant or a bad one.
 */
export function localWhen(iso: string | null | undefined, timeZone?: string): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit", ...(timeZone ? { timeZone } : {}) });
}
