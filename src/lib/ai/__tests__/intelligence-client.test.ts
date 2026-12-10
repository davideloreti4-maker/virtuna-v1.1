// src/lib/ai/__tests__/intelligence-client.test.ts
/**
 * Competitor intelligence runs on the one DashScope client (getQwenClient): the request carries the
 * registry's `intelligence` model and enable_thinking:false, a 503 is retried once by retryingFetch
 * (the SDK itself never retries), the call is metered, and strategy analysis retries a non-JSON reply
 * once. The network is the only fake: `fetch` is stubbed before the client is first built.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { _setCostWriterForTest, type CostRow } from "@/lib/billing/cost-ledger";
import type { CompetitorContext } from "../types";

const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
let replies: Array<() => Response> = [];
const rows: CostRow[] = [];

function reply(content: string): Response {
  return new Response(
    JSON.stringify({
      id: "r", object: "chat.completion", created: 0, model: "qwen3.8-flash",
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
      usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}
const busy = (): Response => new Response(JSON.stringify({ error: { message: "busy" } }), { status: 503, headers: { "content-type": "application/json" } });

const STRATEGY = { hooks: [], content_series: [], psychological_triggers: [], overall_strategy: "s", strengths: [], weaknesses: [] };
const VIRAL = { videos: [] };
const GAP = { competitor_only: [], user_only: [], shared: [], overall_recommendation: "r" };
const CTX: CompetitorContext = {
  handle: "example_creator", followerCount: 1000, heartCount: 5000, videoCount: 40, bio: null,
  topHashtags: [], cadence: null, engagementRate: null, averageViews: null, growthVelocity: null,
  topVideoCaptions: [], durationBreakdown: [],
};

beforeAll(() => {
  vi.stubEnv("DASHSCOPE_API_KEY", "test-key");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    requests.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
    const next = replies.shift();
    if (!next) throw new Error("no reply queued");
    return next();
  }));
  _setCostWriterForTest({ insert: async (row) => { rows.push(row); }, markDelivered: async () => {} });
});
afterAll(() => {
  _setCostWriterForTest(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
beforeEach(() => { requests.length = 0; rows.length = 0; replies = []; });

describe("competitor intelligence on the shared client", () => {
  it("sends the intelligence role's model with thinking off, and meters the call", async () => {
    const { roleModel } = await import("@/lib/engine/qwen/roles");
    const { analyzeStrategy } = await import("../strategy-analysis");
    replies = [() => reply(JSON.stringify(STRATEGY))];
    const out = await analyzeStrategy(CTX);
    expect(out.analysis.overall_strategy).toBe("s");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toContain("dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions");
    expect(requests[0]?.body.model).toBe(roleModel("intelligence"));
    expect(requests[0]?.body.enable_thinking).toBe(false);
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]?.model).toBe(roleModel("intelligence"));
  });

  it("recovers from one 503", async () => {
    const { explainViralVideos } = await import("../viral-explainer");
    replies = [busy, () => reply(JSON.stringify(VIRAL))];
    const out = await explainViralVideos("example_creator", 1000, []);
    expect(out.analysis.videos).toEqual([]);
    expect(requests).toHaveLength(2);
  });

  it("gives up after the one retry when DashScope stays busy", async () => {
    const { analyzeHashtagGap } = await import("../viral-explainer");
    replies = [busy, busy, busy];
    await expect(analyzeHashtagGap("example_creator", [], [], [])).rejects.toMatchObject({ status: 503 });
    expect(requests).toHaveLength(2);
    // A refused call is not billed, so nothing reaches the ledger (the first test shows a row does land).
    await new Promise((r) => setTimeout(r, 20));
    expect(rows).toEqual([]);
  });

  it("asks again once when the first reply is not JSON", async () => {
    const { analyzeStrategy } = await import("../strategy-analysis");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      replies = [() => reply("Sure! Here is the analysis you asked for."), () => reply(JSON.stringify(STRATEGY))];
      const out = await analyzeStrategy(CTX);
      expect(out.analysis.overall_strategy).toBe("s");
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("Qwen reply was not JSON, retrying:", "Sure! Here is the analysis you asked for.");
      expect(requests).toHaveLength(2);
      expect(String((requests[1]?.body.messages as Array<{ content: string }> | undefined)?.[0]?.content)).toContain("not valid JSON");
    } finally {
      warn.mockRestore();
    }
  });

  it("names the schema issues when the first reply is JSON of the wrong shape", async () => {
    const { analyzeStrategy } = await import("../strategy-analysis");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      replies = [() => reply(JSON.stringify({ ...STRATEGY, hooks: "not a list" })), () => reply(JSON.stringify(STRATEGY))];
      const out = await analyzeStrategy(CTX);
      expect(out.analysis.overall_strategy).toBe("s");
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("Qwen response validation failed, retrying:", [expect.objectContaining({ path: ["hooks"] })]);
    } finally {
      warn.mockRestore();
    }
  });

  it("hashtag gap parses a valid reply", async () => {
    const { analyzeHashtagGap } = await import("../viral-explainer");
    replies = [() => reply(JSON.stringify(GAP))];
    const out = await analyzeHashtagGap("example_creator", [], [], []);
    expect(out.analysis.overall_recommendation).toBe("r");
  });
});
