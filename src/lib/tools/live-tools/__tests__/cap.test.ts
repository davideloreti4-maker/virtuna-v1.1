/**
 * cap.test.ts — the platform-wide daily cap on the chat's live tools (spec 2026-12-10-router-askback-tools §5).
 * The database is the one I/O boundary (`rpc`, scripted); the claim's reading of its answer is the real code.
 * It fails closed: only an explicit `true` from claim_chat_live_call lets a call through.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { LIVE_CALLS_PER_DAY, claimLiveCall } from "@/lib/tools/live-tools/cap";

afterEach(() => vi.restoreAllMocks());

const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});

describe("claimLiveCall", () => {
  it("claims through claim_chat_live_call with the cap of 20", async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    await claimLiveCall({ rpc });
    expect(LIVE_CALLS_PER_DAY).toBe(20);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("claim_chat_live_call", { p_cap: 20 });
  });

  it("is ok when the database says true", async () => {
    expect(await claimLiveCall({ rpc: async () => ({ data: true, error: null }) })).toBe("ok");
  });

  it("is paused when the database says false (the 21st call of the day)", async () => {
    expect(await claimLiveCall({ rpc: async () => ({ data: false, error: null }) })).toBe("paused");
  });

  it("is paused on an error, a missing function, or no answer", async () => {
    const warn = quiet();
    expect(await claimLiveCall({ rpc: async () => ({ data: null, error: { message: "function public.claim_chat_live_call(integer) does not exist" } }) })).toBe("paused");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("does not exist"));
    expect(await claimLiveCall({ rpc: async () => ({ data: null, error: null }) })).toBe("paused");
    // Only the boolean true counts: a truthy look-alike is not a claim.
    expect(await claimLiveCall({ rpc: async () => ({ data: "true", error: null }) })).toBe("paused");
    expect(await claimLiveCall({ rpc: async () => ({ data: 1, error: null }) })).toBe("paused");
  });

  it("is paused when the call throws", async () => {
    const warn = quiet();
    expect(
      await claimLiveCall({
        rpc: async () => {
          throw new Error("fetch failed");
        },
      }),
    ).toBe("paused");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("fetch failed"));
  });
});
