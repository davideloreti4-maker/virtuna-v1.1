/**
 * index.test.ts — `runLiveTool`, the one door the chat loop calls for a live tool (spec 2026-12-10-router-askback-tools
 * §5): it claims the daily cap first, a paused claim runs nothing and says so in words the creator can be told,
 * and a claimed call runs its tool tagged in the usage ledger with the tool's name. The database is the only I/O
 * faked (the service client's rpc); the claim, the dispatch and the tool modules are the real code.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ rpc }) }));

import { createLiveToolRunner, runLiveTool, type LiveToolContext } from "@/lib/tools/live-tools";
import { currentUsageTag, metered } from "@/lib/billing/usage-context";

const ctx: LiveToolContext = { platform: "tiktok", niche: "meal prep" };

beforeEach(() => rpc.mockReset());
afterEach(() => vi.restoreAllMocks());

describe("runLiveTool", () => {
  it("a paused day runs nothing and gives the creator the sentence to hear", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    for (const name of ["read_video", "find_videos", "read_creator"] as const) {
      expect(await runLiveTool(name, {}, ctx)).toEqual({
        ok: false,
        error: "live search is paused for today",
        tell_the_creator: "Live search is paused for today. It opens again tomorrow.",
      });
    }
    expect(rpc).toHaveBeenCalledWith("claim_chat_live_call", { p_cap: 20 });
  });

  it("a counter that cannot be read pauses too (fails closed)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "permission denied" } });
    expect(await runLiveTool("find_videos", { query: "x" }, ctx)).toMatchObject({ ok: false, error: "live search is paused for today" });
  });

  it("a claimed call reaches its tool module (not built yet in this task)", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    for (const name of ["read_video", "find_videos", "read_creator"] as const) {
      expect(await runLiveTool(name, {}, ctx)).toEqual({ ok: false, error: "not built yet" });
    }
    expect(rpc).toHaveBeenCalledTimes(3);
  });
});

describe("createLiveToolRunner", () => {
  it("claims before it runs, passes the arguments and the context, and tags the run with the tool's name", async () => {
    const order: string[] = [];
    const seen: Array<{ action: string; args: Record<string, unknown>; ctx: LiveToolContext }> = [];
    const run = createLiveToolRunner({
      claim: async () => {
        order.push("claim");
        return "ok";
      },
      tools: {
        read_creator: async (args, c) => {
          order.push("run");
          seen.push({ action: currentUsageTag().action, args, ctx: c });
          return { ok: true, result: { usual_views: 1 } };
        },
      },
    });

    const result = await metered(async () => run("read_creator", { handle: "example_creator", platform: "tiktok" }, ctx))();

    expect(result).toEqual({ ok: true, result: { usual_views: 1 } });
    expect(order).toEqual(["claim", "run"]);
    expect(seen).toEqual([{ action: "read_creator", args: { handle: "example_creator", platform: "tiktok" }, ctx }]);
  });

  it("a paused claim never reaches the tool", async () => {
    const tool = vi.fn(async () => ({ ok: true as const, result: {} }));
    const run = createLiveToolRunner({ claim: async () => "paused", tools: { read_video: tool } });
    expect(await run("read_video", { url: "https://www.tiktok.com/@example_creator/video/1" }, ctx)).toMatchObject({ ok: false });
    expect(tool).not.toHaveBeenCalled();
  });
});
