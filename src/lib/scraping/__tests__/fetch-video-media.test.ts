/** @vitest-environment node */

/**
 * fetchVideoMedia sends the Apify token to Apify and to nobody else. `fetch` is the network boundary
 * and is the only thing stood in for: it records what would have gone over the wire.
 *
 * The CDN links are the real hosts from the 2026-12-07 Instagram probe (paths trimmed).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchVideoMedia } from "../fetch-video-media";

const TOKEN = "apify_api_test_token";
const sent: Array<{ url: string; auth: string | null }> = [];

function recordFetch(status = 200) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    sent.push({ url: String(input), auth: new Headers(init?.headers).get("authorization") });
    return new Response("mp4-bytes", { status, headers: { "Content-Type": "video/mp4" } });
  });
}

afterEach(() => {
  sent.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const RECORD = "https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4?signature=abc";

describe("fetchVideoMedia", () => {
  it("sends the token to Apify's key-value store in the header, never in the URL", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    recordFetch();
    const res = await fetchVideoMedia(RECORD);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("mp4-bytes");
    expect(sent).toEqual([{ url: RECORD, auth: `Bearer ${TOKEN}` }]);
  });

  it.each([
    "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4",
    "https://instagram.flov2-1.fna.fbcdn.net/v/t16/Dgh9rnOB1TS.mp4?oe=6B18B1F4",
    "https://p16-sign.tiktokcdn-us.com/obj/video-1.mp4",
    "https://api.apify.com.evil.io/v2/key-value-stores/kv1/records/video-1.mp4",
    "https://evilapify.com/v2/key-value-stores/kv1/records/video-1.mp4",
    "https://evil.example.com/video.mp4?host=api.apify.com",
    "http://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4",
  ])("never sends the token to %s", async (url) => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    recordFetch();
    await fetchVideoMedia(url);
    expect(sent).toEqual([{ url, auth: null }]);
    expect(sent[0]!.url).not.toContain(TOKEN);
  });

  it("sends no header at all when no token is set", async () => {
    vi.stubEnv("APIFY_TOKEN", "");
    recordFetch();
    await fetchVideoMedia(RECORD);
    expect(sent).toEqual([{ url: RECORD, auth: null }]);
  });

  it("passes the caller's signal and headers through, as a plain object, with the token added for Apify", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes"));
    const controller = new AbortController();
    await fetchVideoMedia(RECORD, { signal: controller.signal, headers: { Range: "bytes=0-" } });
    const init = spy.mock.calls[0]![1]!;
    expect(init.signal).toBe(controller.signal);
    expect(init.headers).toEqual({ Range: "bytes=0-", Authorization: `Bearer ${TOKEN}` });
  });

  it("to any other host the caller's headers go as they are, and no token is added", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes"));
    const ig = "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4";
    await fetchVideoMedia(ig, { headers: new Headers({ Range: "bytes=0-" }) });
    expect(spy.mock.calls[0]![1]!.headers).toEqual({ range: "bytes=0-" });
  });

  it("hands back the response as it came: a refused download stays a 403 for the caller to name", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    recordFetch(403);
    expect((await fetchVideoMedia(RECORD)).status).toBe(403);
  });
});
