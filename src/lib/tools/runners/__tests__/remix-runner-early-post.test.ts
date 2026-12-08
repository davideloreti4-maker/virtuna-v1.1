/** @vitest-environment node */

/**
 * The remix's post reaches the wait while "Getting the video" still works (live run 2026-12-08: the chip
 * only came after our download + re-host of the mp4, ~80 s in, though the actor had the post at +42 s).
 *
 * The runner and `resolveAndRehost` run for real. The I/O is stood in for: the Apify client, the storage
 * bucket, `fetch` (the mp4 download) and the Omni model call — which answers with nothing, so the run ends
 * at decode_failed right after the part this file is about. Every boundary writes to one ordered log.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const log = vi.hoisted(() => [] as string[]);

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return { start: async () => ({ id: "run-1", status: "READY" }) };
    }
    run() {
      return {
        waitForFinish: async () => {
          log.push("actor:finished");
          return { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
        },
        abort: async () => ({}),
        get: async () => ({ usageTotalUsd: 0 }), // the cost read
      };
    }
    dataset() {
      return {
        listItems: async () => ({
          items: [
            {
              id: "7683192334585974047",
              webVideoUrl: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047",
              text: "caption",
              createTime: 1_717_000_000,
              playCount: 6_200_000,
              diggCount: 1_000,
              shareCount: 100,
              commentCount: 200,
              collectCount: 300,
              hashtags: [],
              authorMeta: { name: "seattlehanddoc" },
              videoMeta: { duration: 31, coverUrl: "https://p16-sign.tiktokcdn-us.com/cover.jpeg" },
              mediaUrls: ["https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4?signature=abc"],
            },
          ],
        }),
      };
    }
  }
  return { ApifyClient };
});

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        upload: async () => {
          log.push("upload");
          return { error: null };
        },
        createSignedUrl: async () => ({ data: { signedUrl: "https://proj.supabase.co/signed.mp4" }, error: null }),
        remove: async () => {
          log.push("cleanup");
          return { error: null };
        },
      }),
    },
  }),
}));

// The Omni read is a model call (DashScope): it answers with no analysis, so the decode fails gracefully.
vi.mock("@/lib/engine/qwen/omni-analysis", () => ({
  analyzeVideoWithOmni: async () => {
    log.push("omni");
    return { geminiResult: null };
  },
}));

import { runRemixPipeline } from "../remix-runner";

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  log.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    log.push("fetch:mp4");
    return new Response(new Uint8Array([0, 0, 0, 24]), { status: 200 });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function run() {
  return runRemixPipeline({
    url: "https://www.tiktok.com/@/video/7683192334585974047",
    platform: "tiktok",
    profileRow: null,
    requestId: "req-early",
    onStage: (name, status) => log.push(`stage:${name}:${status}`),
    onEvidence: (evidence) => {
      log.push("evidence");
      evidences.push(evidence);
    },
  });
}
const evidences: unknown[] = [];

describe("runRemixPipeline — the post, while the video is still being fetched", () => {
  it("sends the post's evidence once the actor returns, before the mp4 download and re-host, inside Resolving", async () => {
    evidences.length = 0;
    const out = await run();
    expect(out.error).toBe("decode_failed");
    expect(log.slice(0, log.indexOf("omni") + 1)).toEqual([
      "stage:Resolving:active",
      "actor:finished",
      "evidence",
      "fetch:mp4",
      "upload",
      "stage:Resolving:done",
      "stage:Decoding:active",
      "omni",
    ]);
    expect(evidences).toEqual([
      {
        headline: "Reworking this video",
        items: [
          {
            kind: "video",
            label: "seattlehanddoc",
            image: "https://p16-sign.tiktokcdn-us.com/cover.jpeg",
            href: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047",
            metric: "6.2M views",
          },
        ],
      },
    ]);
    // The temp mp4 is still dropped.
    expect(log).toContain("cleanup");
  });

  it("a post whose file will not download still showed: one evidence, then resolve_failed", async () => {
    evidences.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(globalThis.fetch).mockResolvedValue(new Response("denied", { status: 403 }));
    const out = await run();
    expect(out.error).toBe("resolve_failed");
    expect(evidences).toHaveLength(1);
    expect(log).not.toContain("stage:Resolving:done");
  });
});
