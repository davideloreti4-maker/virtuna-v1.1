/**
 * index.test.ts — `runLiveTool`, the one door the chat loop calls for a live tool (spec 2026-12-10-router-askback-tools
 * §5): a tool's free check answers first without a cap slot; otherwise it claims the daily cap, a paused claim runs
 * nothing and says so in words the creator can be told, and a claimed call runs its tool tagged in the usage ledger
 * with the tool's name. An ok answer's ledger rows are marked delivered (they count on the creator's weekly meter), a
 * failed one's are not, and the turn's own rows are never touched. Faked only at the database: the service client's
 * rpc and table reads, and the ledger's writer (`_setCostWriterForTest`); the claim, the dispatch, the scopes and the
 * modules are real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const from = vi.fn();
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ rpc, from }) }));

// Apify, the other I/O boundary: a TikTok search that finds nothing, and a TikTok account with three posts.
const scrapeVideos = vi.fn(async () => []);
const scrapeProfileBundle = vi.fn(async () => ({
  profile: { handle: "example_creator", displayName: "", bio: "", avatarUrl: "", verified: false, followerCount: 1, followingCount: 0, heartCount: 0, videoCount: 3 },
  videos: [100, 200, 300].map((views) => ({
    platformVideoId: `v${views}`,
    videoUrl: "",
    caption: "",
    views,
    likes: 0,
    comments: 0,
    shares: null,
    saves: null,
    hashtags: [],
    durationSeconds: 10,
    postedAt: new Date("2026-11-01T00:00:00Z"),
  })),
  subCoverage: "0/3",
}));
vi.mock("@/lib/scraping/apify-provider", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ApifyScrapingProvider: class {
    scrapeVideos = scrapeVideos;
    scrapeProfileBundle = scrapeProfileBundle;
  },
}));

/** A table read that answers `rows`, recording the filters it was given (select/eq/in/limit chain, then awaited). */
function table(rows: unknown[]) {
  const filters: unknown[][] = [];
  const q = {
    filters,
    select: () => q,
    eq: (...a: unknown[]) => (filters.push(["eq", ...a]), q),
    in: (...a: unknown[]) => (filters.push(["in", ...a]), q),
    limit: () => q,
    then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok, fail),
  };
  return q;
}

import { createLiveToolRunner, runLiveTool, type LiveToolContext, type LiveToolResult } from "@/lib/tools/live-tools";
import { _setCostWriterForTest, recordCost, type CostLedgerWriter, type CostRow } from "@/lib/billing/cost-ledger";
import { currentUsageTag, metered, noteUsageUser } from "@/lib/billing/usage-context";

const ctx: LiveToolContext = { platform: "tiktok", niche: "meal prep" };
const ARGS = {
  read_video: { url: "https://www.tiktok.com/@example_creator/video/1" },
  find_videos: { query: "air fryer dinners" },
  read_creator: { handle: "example_creator", platform: "tiktok" },
} as const;
const NAMES = ["read_video", "find_videos", "read_creator"] as const;

beforeEach(() => {
  rpc.mockReset();
  // The library holds no video unless a test says so: read_video's check is a miss and goes on to claim.
  from.mockReset();
  from.mockImplementation(() => table([]));
});
afterEach(() => {
  vi.restoreAllMocks();
  // Back to the shared setup's no-op writer, never the real database one.
  _setCostWriterForTest({ insert: async () => {}, markDelivered: async () => {} });
});

describe("runLiveTool", () => {
  it("a paused day runs nothing and gives the creator the sentence to hear", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    for (const name of NAMES) {
      expect(await runLiveTool(name, { ...ARGS[name] }, ctx)).toEqual({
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
    expect(await runLiveTool("find_videos", { ...ARGS.find_videos }, ctx)).toMatchObject({ ok: false, error: "live search is paused for today" });
  });

  it("a claimed call reaches its tool module (Apify faked: an empty search, a three-post account; read_video's live path is read-video.test.ts)", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await runLiveTool("find_videos", { ...ARGS.find_videos }, ctx)).toEqual({
      ok: true,
      result: { searched: "air fryer dinners", found: 0, note: "no proven videos turned up for that search" },
    });
    expect(scrapeVideos).toHaveBeenCalledWith("air fryer dinners", 30, "search");
    expect(await runLiveTool("read_creator", { ...ARGS.read_creator }, ctx)).toEqual({
      ok: true,
      result: { handle: "example_creator", platform: "tiktok", posts: 3, usual_views: 200, outliers: [] },
    });
    expect(scrapeProfileBundle).toHaveBeenCalledWith("example_creator", 20, undefined, { downloadVideos: false, signal: expect.any(AbortSignal), waitSecs: 110 });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("a video the library already holds is answered from it: no cap slot, nothing resolved", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const lookup = table([
      { id: "row-1", creator_handle: "example_creator", views: 900_000, outlier_multiplier: "8.04", baseline_label: "vs followers", spoken_hook: "A hook", format: "talking-head", why_it_works: "A reason." },
    ]);
    const transcripts = table([{ id: "row-1", sections: [{ transcript_sentences: ["First line.", "Second line."] }, { transcript_sentences: [] }] }]);
    from.mockReturnValueOnce(lookup).mockReturnValueOnce(transcripts);

    const result = await runLiveTool("read_video", { ...ARGS.read_video }, ctx);

    expect(result).toEqual({
      ok: true,
      result: { from: "library", handle: "example_creator", views: 900_000, multiplier: 8, baseline: "vs followers", hook: "A hook", format: "talking-head", why: "A reason.", beats: ["First line. Second line."] },
    });
    expect(from).toHaveBeenCalledWith("outlier_teardowns");
    expect(lookup.filters).toEqual([["eq", "platform", "tiktok"], ["eq", "platform_video_id", "1"]]);
    expect(transcripts.filters).toEqual([["in", "id", ["row-1"]]]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a call missing what the tool needs is refused by its check, and claims no slot", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    for (const name of NAMES) expect(await runLiveTool(name, {}, ctx)).toMatchObject({ ok: false, error: expect.stringContaining(name) });
    expect(await runLiveTool("read_creator", { handle: " @ " }, ctx)).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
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
        read_creator: {
          check: (args) => {
            order.push("check");
            seen.push({ action: currentUsageTag().action, args, ctx });
            return null;
          },
          run: async (args, c) => {
            order.push("run");
            seen.push({ action: currentUsageTag().action, args, ctx: c });
            return { ok: true, result: { usual_views: 1 } };
          },
        },
      },
    });

    const result = await metered(async () => run("read_creator", { ...ARGS.read_creator }, ctx))();

    expect(result).toEqual({ ok: true, result: { usual_views: 1 } });
    expect(order).toEqual(["check", "claim", "run"]);
    expect(seen.map((s) => s.action)).toEqual(["read_creator", "read_creator"]);
    expect(seen[1]).toEqual({ action: "read_creator", args: { ...ARGS.read_creator }, ctx });
  });

  it("a paused claim never reaches the tool", async () => {
    const tool = vi.fn(async () => ({ ok: true as const, result: {} }));
    const run = createLiveToolRunner({ claim: async () => "paused", tools: { read_video: { run: tool } } });
    expect(await run("read_video", { ...ARGS.read_video }, ctx)).toMatchObject({ ok: false });
    expect(tool).not.toHaveBeenCalled();
  });

  it("a check's answer is the answer: no claim and no run, an ok one (a free library hit) as much as a refusal", async () => {
    for (const answer of [
      { ok: true, result: { from: "library" } },
      { ok: false, error: "not a TikTok or Instagram video link" },
    ] satisfies LiveToolResult[]) {
      const claim = vi.fn(async () => "ok" as const);
      const tool = vi.fn(async () => ({ ok: true as const, result: {} }));
      const run = createLiveToolRunner({ claim, tools: { read_video: { check: async () => answer, run: tool } } });
      expect(await run("read_video", { ...ARGS.read_video }, ctx)).toEqual(answer);
      expect(claim).not.toHaveBeenCalled();
      expect(tool).not.toHaveBeenCalled();
    }
  });
});

describe("the creator's weekly meter (spec §5)", () => {
  function memoryWriter() {
    const rows: CostRow[] = [];
    const writer: CostLedgerWriter = {
      async insert(row) {
        await new Promise((r) => setTimeout(r, 5));
        rows.push(row);
      },
      async markDelivered(requestId, action) {
        for (const r of rows) if (r.request_id === requestId && r.action === action) r.delivered = true;
      },
    };
    return { writer, rows };
  }
  const settle = () => new Promise((r) => setTimeout(r, 40));
  const apify = { provider: "apify" as const, model: "actor", usd: 0.1, estimated: true };
  const qwen = { provider: "qwen" as const, model: "m", usd: 0.001, estimated: false };

  /** A chat turn that spends, then calls the live tool, which spends and answers `answer`. */
  const turn = async (answer: LiveToolResult, check?: () => LiveToolResult | null) => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    const run = createLiveToolRunner({
      claim: async () => "ok",
      tools: {
        find_videos: {
          ...(check ? { check } : {}),
          run: async () => {
            recordCost(apify);
            return answer;
          },
        },
      },
    });
    await metered(async () => {
      noteUsageUser("u1", "chat");
      recordCost(qwen); // the chat model's own round
      await run("find_videos", { ...ARGS.find_videos }, ctx);
    })();
    await settle();
    return rows.map((r) => [r.action, r.provider, r.delivered]);
  };

  it("an ok answer's rows are marked delivered; the turn's chat rows are left to the turn", async () => {
    expect(await turn({ ok: true, result: { found: 2 } })).toEqual([
      ["chat", "qwen", false],
      ["find_videos", "apify", true],
    ]);
  });

  it("a failed answer's rows are not", async () => {
    expect(await turn({ ok: false, error: "the search came back empty" })).toEqual([
      ["chat", "qwen", false],
      ["find_videos", "apify", false],
    ]);
  });
});
