import { afterEach, describe, expect, it, vi } from "vitest";

const flag = vi.hoisted(() => ({ value: "unset" as "set" | "unset" | "unknown" }));
vi.mock("@/lib/threads/stop-flags", () => ({ readStopFlag: vi.fn(async () => flag.value) }));
import { TurnControl } from "@/lib/tools/turn-control";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
afterEach(() => vi.useRealTimers());

describe("TurnControl", () => {
  it("a disconnect with the flag set is a Stop", async () => {
    flag.value = "set";
    const c = new TurnControl({ userId: "u1", turnId: TURN });
    await c.onDisconnect();
    expect(c.signal.aborted).toBe(true);
    expect(c.reason()).toBe("stop");
  });

  it("a disconnect without the flag is the creator leaving: nothing stops", async () => {
    flag.value = "unset";
    const c = new TurnControl({ userId: "u1", turnId: TURN });
    await c.onDisconnect();
    expect(c.signal.aborted).toBe(false);
    expect(c.reason()).toBeNull();
  });

  it("an unreadable flag at disconnect ends the turn as unknown; at a checkpoint it changes nothing", async () => {
    flag.value = "unknown";
    const atRound = new TurnControl({ userId: "u1", turnId: TURN });
    await atRound.checkpoint();
    expect(atRound.signal.aborted).toBe(false);
    const atDisconnect = new TurnControl({ userId: "u1", turnId: TURN });
    await atDisconnect.onDisconnect();
    expect(atDisconnect.reason()).toBe("unknown");
  });

  it("the soft deadline aborts with reason deadline, and dispose clears it", () => {
    vi.useFakeTimers();
    const c = new TurnControl({ userId: "u1", turnId: TURN, deadlineMs: 1000 });
    c.startDeadline();
    vi.advanceTimersByTime(1000);
    expect(c.reason()).toBe("deadline");
    const d = new TurnControl({ userId: "u1", turnId: TURN, deadlineMs: 1000 });
    d.startDeadline();
    d.dispose();
    vi.advanceTimersByTime(2000);
    expect(d.signal.aborted).toBe(false);
  });
});
