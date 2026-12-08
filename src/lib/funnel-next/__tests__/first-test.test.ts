import { describe, expect, it, vi } from "vitest";
import { latestPostUrl, runFirstTest } from "../first-test";

function fakeFetch(analyzeStatus = 200) {
  const calls: Array<[string, RequestInit | undefined]> = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init]);
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: "th1" }));
    if (url === "/api/threads/th1" || url.startsWith("/api/audiences/")) return new Response("{}");
    if (url === "/api/analyze") return new Response(JSON.stringify({ overall_score: 70 }), { status: analyzeStatus });
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe("runFirstTest", () => {
  it("their latest post: a new thread pinned to the new audience, the link tested there", async () => {
    const { fetcher, calls } = fakeFetch();
    await runFirstTest("aud1", { kind: "link", url: "https://www.tiktok.com/@me/video/9" }, fetcher);
    expect(calls.map(([u]) => u)).toEqual(["/api/threads/new", "/api/threads/th1", "/api/analyze"]);
    expect(JSON.parse(String(calls[1]![1]!.body))).toEqual({ active_audience_id: "aud1" });
    expect(JSON.parse(String(calls[2]![1]!.body))).toEqual({ input_mode: "video_url", video_url: "https://www.tiktok.com/@me/video/9", content_type: "video", thread_id: "th1" });
  });
  it("creator path: an uploaded video, as Reels on an Instagram creator's audience", async () => {
    const { fetcher, calls } = fakeFetch();
    await runFirstTest("aud1", { kind: "upload", storagePath: "u1/abc.mp4", platform: "instagram" }, fetcher);
    expect(JSON.parse(String(calls.at(-1)![1]!.body))).toEqual({ input_mode: "video_upload", video_storage_path: "u1/abc.mp4", content_type: "video", thread_id: "th1", platform: "instagram" });
  });
  it("throws when the Test fails, so the card can offer Try again", async () => {
    await expect(runFirstTest("aud1", { kind: "link", url: "https://www.tiktok.com/@me/video/9" }, fakeFetch(500).fetcher)).rejects.toThrow();
  });
});

describe("latestPostUrl", () => {
  it("the latest post's link, null when there is none, a throw for anything else", async () => {
    const ok = (async () => new Response(JSON.stringify({ url: "https://www.tiktok.com/@me/video/9", coverUrl: null, postedAt: null }))) as unknown as typeof fetch;
    expect(await latestPostUrl("tiktok", ok)).toBe("https://www.tiktok.com/@me/video/9");
    const none = (async () => new Response(JSON.stringify({ error: "no_posts" }), { status: 404 })) as unknown as typeof fetch;
    expect(await latestPostUrl("instagram", none)).toBeNull();
    const broken = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    await expect(latestPostUrl("tiktok", broken)).rejects.toThrow();
  });
});
