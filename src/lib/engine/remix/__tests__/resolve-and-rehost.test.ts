/** @vitest-environment node */

/**
 * A video file that will not download is `download_failed` (spec 2026-12-07 §4), not
 * `scrape_failed`: the post WAS found. The provider and this helper run for real; the Apify
 * client, the storage bucket and `fetch` are the I/O boundaries and are stood in for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const uploads = vi.hoisted(() => [] as string[]);

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return { start: async () => ({ id: "run-1", status: "READY" }) };
    }
    run() {
      return {
        waitForFinish: async () => ({ defaultDatasetId: "ds-1", status: "SUCCEEDED" }),
        abort: async () => ({}),
        get: async () => ({ usageTotalUsd: 0 }), // the cost read
      };
    }
    dataset() {
      return {
        listItems: async () => ({
          items: [
            {
              id: "7386776370245815560",
              webVideoUrl: "https://www.tiktok.com/@zachking/video/7386776370245815560",
              text: "caption",
              createTime: 1_717_000_000,
              playCount: 50_000,
              diggCount: 1_000,
              shareCount: 100,
              commentCount: 200,
              collectCount: 300,
              hashtags: [],
              videoMeta: { duration: 20 },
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
        upload: async (path: string) => {
          uploads.push(path);
          return { error: null };
        },
        createSignedUrl: async () => ({ data: { signedUrl: "https://proj.supabase.co/signed.mp4" }, error: null }),
        remove: async () => ({ error: null }),
      }),
    },
  }),
}));

import { resolveAndRehost } from "../resolve-and-rehost";
import { IngestError } from "@/lib/scraping/types";

const POST = "https://www.tiktok.com/@zachking/video/7386776370245815560";

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  uploads.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("resolveAndRehost — the download step", () => {
  it("a file that answers 403 is download_failed, and nothing is uploaded", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("denied", { status: 403 }));
    const err = await resolveAndRehost(POST, "req-1").then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(IngestError);
    expect((err as IngestError).kind).toBe("download_failed");
    expect(String((err as IngestError).cause)).toContain("HTTP 403");
    expect(uploads).toEqual([]);
  });

  it("a download that THROWS is download_failed, logged with the host and undici's cause, and nothing is uploaded", async () => {
    // undici's shape: a bare "fetch failed", the reason under `cause`.
    const timeout = Object.assign(
      new Error("Connect Timeout Error (attempted address: api.apify.com:443, timeout: 10000ms)"),
      { name: "ConnectTimeoutError", code: "UND_ERR_CONNECT_TIMEOUT" },
    );
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed", { cause: timeout }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = await resolveAndRehost(POST, "req-3").then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(IngestError);
    expect((err as IngestError).kind).toBe("download_failed");
    expect((err as IngestError).url).toBe(POST);
    expect(String((err as IngestError).cause)).toBe("TypeError: fetch failed");
    expect(uploads).toEqual([]);

    // The real logger, read at its console boundary: the host, never the record's signed query.
    const line = warn.mock.calls.map((c) => String(c[0])).find((l) => l.includes("mp4_download_failed"));
    expect(line).toBeDefined();
    expect(line).toContain('"host":"api.apify.com"');
    expect(line).toContain('"status":null');
    expect(line).toContain('"error":"TypeError: fetch failed"');
    expect(line).toContain(
      '"cause":"ConnectTimeoutError: Connect Timeout Error (attempted address: api.apify.com:443, timeout: 10000ms) [UND_ERR_CONNECT_TIMEOUT]"',
    );
    expect(line).not.toContain("signature=abc");
  });

  it("a file that downloads is re-hosted at the temp path", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes", { status: 200 }));
    const result = await resolveAndRehost(POST, "req-2");
    expect(uploads).toEqual(["remix-temp/req-2.mp4"]);
    expect(result.signedUrl).toBe("https://proj.supabase.co/signed.mp4");
  });
});
