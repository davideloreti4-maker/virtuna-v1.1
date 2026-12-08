/** @vitest-environment node */

/**
 * The post is in hand the moment the actor returns (live run 2026-12-08: scraped at +25 s, the actor's
 * download done at +42 s, but the remix's "Got the video" chip only at ~+80 s, after our own download of the
 * mp4 and its re-host upload). `onPost` hands the post's cover, @handle, views and link to the caller
 * BEFORE the mp4 is fetched, so the wait can show the video while it is still being fetched.
 *
 * The provider and this helper run for real; the Apify client, the storage bucket and `fetch` are the I/O
 * boundaries and are stood in for, each writing to one ordered log.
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
        remove: async () => ({ error: null }),
      }),
    },
  }),
}));

import { resolveAndRehost } from "../resolve-and-rehost";

const LINK = "https://www.tiktok.com/@/video/7683192334585974047";

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  log.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("resolveAndRehost — the post, before the file", () => {
  it("hands over the post once the actor returns, before the mp4 is fetched and re-hosted", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      log.push("fetch:mp4");
      return new Response(new Uint8Array([0, 0, 0, 24]), { status: 200 });
    });
    const posts: unknown[] = [];
    const out = await resolveAndRehost(LINK, "req-early", {
      onPost: (post) => {
        log.push("post");
        posts.push(post);
      },
    });

    expect(log).toEqual(["actor:finished", "post", "fetch:mp4", "upload"]);
    expect(posts).toEqual([
      {
        handle: "seattlehanddoc",
        coverUrl: "https://p16-sign.tiktokcdn-us.com/cover.jpeg",
        views: 6_200_000,
        sourceUrl: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047",
        durationSeconds: 31,
      },
    ]);
    // The result still carries the same facts (the card's receipt reads them from here).
    expect(out).toMatchObject({ handle: "seattlehanddoc", views: 6_200_000, durationSeconds: 31 });
    await out.cleanup();
  });

  it("a post whose file will not download was still found: it was handed over, then the run fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("denied", { status: 403 }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const onPost = vi.fn();
    await expect(resolveAndRehost(LINK, "req-403", { onPost })).rejects.toMatchObject({ kind: "download_failed" });
    expect(onPost).toHaveBeenCalledTimes(1);
    expect(log).not.toContain("upload");
  });

  it("a caller whose onPost throws still gets its video", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([1]), { status: 200 }));
    const out = await resolveAndRehost(LINK, "req-throw", {
      onPost: () => {
        throw new Error("evidence emit failed");
      },
    });
    expect(out.signedUrl).toBe("https://proj.supabase.co/signed.mp4");
    await out.cleanup();
  });
});
