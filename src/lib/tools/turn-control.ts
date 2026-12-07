/**
 * turn-control.ts — why a chat turn is ending early, if it is (turn durability spec §4.2).
 *
 * - The browser disconnected and the Stop flag is set → "stop".
 * - The browser disconnected and the flag is NOT set → the creator left; nothing stops (rule 3).
 * - The browser disconnected and the flag cannot be read → "unknown" (saved as cut off).
 * - The soft deadline passed → "deadline" (saved as cut off).
 * - At a round boundary the flag is read too, and on an interval while the loop works (`watch`), since
 *   a platform may never report the disconnect; only "set" acts there, since the creator may still be
 *   connected and an unreadable flag says nothing about them.
 */
import { readStopFlag } from "@/lib/threads/stop-flags";

export const SOFT_DEADLINE_MS = 270_000;
/** How often `watch` reads the flag: one Upstash read per 2 s of loop time, at most one at a time. */
export const STOP_WATCH_MS = 2_000;
type Reason = "stop" | "deadline" | "unknown";

export class TurnControl {
  private readonly controller = new AbortController();
  private why: Reason | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watcher: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly opts: { userId: string; turnId: string; deadlineMs?: number }) {}

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  reason(): Reason | null {
    return this.why;
  }

  private end(why: Reason): void {
    if (this.why) return;
    this.why = why;
    this.controller.abort(why);
  }

  async onDisconnect(): Promise<void> {
    if (this.why) return;
    const flag = await readStopFlag(this.opts.userId, this.opts.turnId);
    if (flag === "set") this.end("stop");
    else if (flag === "unknown") this.end("unknown");
  }

  async checkpoint(): Promise<void> {
    if (this.why) return;
    if ((await readStopFlag(this.opts.userId, this.opts.turnId)) === "set") this.end("stop");
  }

  startDeadline(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.end("deadline"), this.opts.deadlineMs ?? SOFT_DEADLINE_MS);
  }

  /**
   * Reads the flag every `STOP_WATCH_MS` until `dispose()`, so a Stop is seen while the loop is blocked
   * (a skill run, a long round) even where the disconnect never arrives. A read still out skips the tick.
   */
  watch(): void {
    if (this.watcher) clearInterval(this.watcher);
    let reading = false;
    this.watcher = setInterval(() => {
      if (reading || this.why) return;
      reading = true;
      void this.checkpoint()
        .catch(() => {})
        .finally(() => (reading = false));
    }, STOP_WATCH_MS);
  }

  /** Ends the deadline and the watch. */
  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.watcher) clearInterval(this.watcher);
    this.timer = null;
    this.watcher = null;
  }
}
