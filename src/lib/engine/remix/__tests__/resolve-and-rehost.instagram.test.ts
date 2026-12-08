/** @vitest-environment node */

/**
 * Remix's fetch of an Instagram reel (spec 2026-12-07 §3 PR2): `resolveAndRehost` hands the link to the
 * dispatching resolver, which reads it with the reel actor, and the mp4 is downloaded from Instagram's CDN
 * WITHOUT the Apify token (fetch-video-media.ts) and re-hosted at the temp path. The provider, instagram.ts and
 * fetchVideoMedia run for real on the probe's real reel; the Apify client, `fetch` and the storage bucket are
 * the I/O boundaries and are stood in for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import probe from "@/lib/scraping/__tests__/fixtures/instagram-reels.json";

const fake = vi.hoisted(() => ({
  items: [] as unknown[],
  calls: [] as Array<{ actorId: string; input: Record<string, unknown> }>,
  uploads: [] as string[],
}));

// The client's shape as apify-run.ts drives it: start the run, wait on it by id, abort it if unfinished.
vi.mock("apify-client", () => {
  class ApifyClient {
    actor(actorId: string) {
      return {
        start: async (input: Record<string, unknown>) => {
          fake.calls.push({ actorId, input });
          return { id: "run-ig", status: "READY" };
        },
      };
    }
    run(id: string) {
      return {
        waitForFinish: async () => ({ id, defaultDatasetId: "ds-ig", status: "SUCCEEDED" }),
        abort: async () => ({ id, status: "ABORTED" }),
        // The usage ledger reads each finished run's cost (apify-run.ts recordRunCost).
        get: async () => ({ id, usageTotalUsd: 0 }),
      };
    }
    dataset() {
      return { listItems: async () => ({ items: fake.items }) };
    }
  }
  return { ApifyClient };
});

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        upload: async (path: string) => {
          fake.uploads.push(path);
          return { error: null };
        },
        createSignedUrl: async () => ({ data: { signedUrl: "https://proj.supabase.co/signed.mp4" }, error: null }),
        remove: async () => ({ error: null }),
      }),
    },
  }),
}));

import { resolveAndRehost } from "../resolve-and-rehost";
import { IG_REEL_ACTOR } from "@/lib/scraping/instagram";
import { IngestError } from "@/lib/scraping/types";

const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  fake.items = probe.run2_single_reel.items;
  fake.calls.length = 0;
  fake.uploads.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("resolveAndRehost — an Instagram reel", () => {
  it("is read by the reel actor, downloaded from Instagram's CDN with no Apify token, and re-hosted at the temp path", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes", { status: 200 }));

    const result = await resolveAndRehost(REEL, "req-ig");

    expect(fake.calls).toEqual([{ actorId: IG_REEL_ACTOR, input: { username: [REEL], resultsLimit: 1 } }]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [target, init] = fetchSpy.mock.calls[0]!;
    expect(new URL(String(target)).hostname).toBe("scontent-fra3-1.cdninstagram.com");
    expect(new Headers((init as RequestInit | undefined)?.headers).get("authorization")).toBeNull();
    expect(String(target)).not.toContain("apify_api_test_token");
    expect(fake.uploads).toEqual(["remix-temp/req-ig.mp4"]);
    expect(result).toMatchObject({ signedUrl: "https://proj.supabase.co/signed.mp4", handle: "zachking", sourceUrl: REEL });
  });

  it("a photo post is no_media_url: nothing is downloaded or uploaded", async () => {
    fake.items = [{ ...(probe.run2_single_reel.items[0] as Record<string, unknown>), type: "Image" }];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected fetch"));

    const err = await resolveAndRehost(REEL, "req-photo").then(
      () => null,
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(IngestError);
    expect((err as IngestError).kind).toBe("no_media_url");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(fake.uploads).toEqual([]);
  });
});
