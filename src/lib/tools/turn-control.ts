/**
 * turn-control.ts — why a chat turn is ending early, if it is (turn durability spec §4.2).
 *
 * - The browser disconnected and the Stop flag is set → "stop".
 * - The browser disconnected and the flag is NOT set → the creator left; nothing stops (rule 3).
 * - The browser disconnected and the flag cannot be read → "unknown" (saved as cut off).
 * - The soft deadline passed → "deadline" (saved as cut off).
 * - At a round boundary the flag is read too; only "set" acts there, since the creator is still
 *   connected and an unreadable flag says nothing about them.
 */
import { readStopFlag } from "@/lib/threads/stop-flags";

export const SOFT_DEADLINE_MS = 270_000;
type Reason = "stop" | "deadline" | "unknown";

export class TurnControl {
  private readonly controller = new AbortController();
  private why: Reason | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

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
    this.dispose();
    this.timer = setTimeout(() => this.end("deadline"), this.opts.deadlineMs ?? SOFT_DEADLINE_MS);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
