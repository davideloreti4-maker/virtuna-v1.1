import { describe, expect, it, vi } from "vitest";
import { FirstTestError, latestPostUrl, runFirstTest } from "../first-test";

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
  it("answers the stored result's id, from a fresh run's answer and from a cache hit's", async () => {
    const answering = (body: string) =>
      (async (url: string) => {
        if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: "th1" }));
        if (url === "/api/threads/th1") return new Response("{}");
        return new Response(body, { headers: { "Content-Type": "application/json" } });
      }) as unknown as typeof fetch;
    const link = { kind: "link" as const, url: "https://www.tiktok.com/@me/video/9" };
    // Fresh: analyze's JSON answer carries the row it inserted.
    expect(await runFirstTest("aud1", link, answering(JSON.stringify({ overall_score: 70, id: "Xk3_9aBcD0eF" })))).toBe("Xk3_9aBcD0eF");
    // Cached: the cached payload's own id (sealed for an anonymous session, the id kept).
    expect(await runFirstTest("aud1", link, answering(JSON.stringify({ overall_score: 70, id: "cached-1", heatmap: null, verdict_sealed: true })))).toBe("cached-1");
    // No id (the insert failed) or an unreadable body: the run still succeeded, with nothing to name.
    expect(await runFirstTest("aud1", link, answering(JSON.stringify({ overall_score: 70 })))).toBeNull();
    expect(await runFirstTest("aud1", link, answering("not json"))).toBeNull();
  });
  it("throws when the Test fails, so the card can offer Try again", async () => {
    await expect(runFirstTest("aud1", { kind: "link", url: "https://www.tiktok.com/@me/video/9" }, fakeFetch(500).fetcher)).rejects.toThrow();
  });
});

describe("runFirstTest: how a Test without a result ended", () => {
  const link = { kind: "link" as const, url: "https://www.tiktok.com/@me/video/9" };
  /** The network with this analyze answer (a Response, or a throw: no answer). */
  const withAnalyze = (analyze: () => Response) =>
    (async (url: string) => {
      if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: "th1" }));
      if (url === "/api/threads/th1") return new Response("{}");
      return analyze();
    }) as unknown as typeof fetch;
  const failureOf = (fetcher: typeof fetch) =>
    runFirstTest("aud1", link, fetcher).then(
      () => null,
      (e: unknown) => (e instanceof FirstTestError ? [e.failure, e.status] : e),
    );

  it("no answer to the Test (the request died) is unknown: it may still run", async () => {
    expect(await failureOf(withAnalyze(() => { throw new TypeError("Load failed"); }))).toEqual(["unknown", null]);
  });
  it("a gateway's 502 or 504 is unknown too (the route never answers them)", async () => {
    expect(await failureOf(withAnalyze(() => new Response("", { status: 502 })))).toEqual(["unknown", 502]);
    expect(await failureOf(withAnalyze(() => new Response("", { status: 504 })))).toEqual(["unknown", 504]);
  });
  const unread = (cause: unknown) => () => new Response(JSON.stringify({ error: "Couldn’t finish that read.", cause }), { status: 422 });
  it("a 422 whose cause is the link's for good (a photo post, a video gone, either platform) is untestable", async () => {
    for (const cause of ["postIsPhoto", "reelIsPhoto", "videoUnavailable", "reelUnavailable"])
      expect(await failureOf(withAnalyze(unread(cause))), cause).toEqual(["untestable", 422]);
  });
  it("a 422 whose cause passes (the usage cap, a download), names none, or is not known is failed: Try again sends it again", async () => {
    for (const cause of ["upstreamLimit", "downloadFailed", null, undefined, "somethingNew", 7])
      expect(await failureOf(withAnalyze(unread(cause))), String(cause)).toEqual(["failed", 422]);
    expect(await failureOf(withAnalyze(() => new Response("{}", { status: 422 })))).toEqual(["failed", 422]);
    expect(await failureOf(withAnalyze(() => new Response("<html>", { status: 422 })))).toEqual(["failed", 422]);
  });
  it("any other answer is failed", async () => {
    expect(await failureOf(withAnalyze(() => new Response("{}", { status: 500 })))).toEqual(["failed", 500]);
    expect(await failureOf(withAnalyze(() => new Response("{}", { status: 402 })))).toEqual(["failed", 402]);
  });
  it("a thread that could not be made, answer or none, is failed: the Test was never sent", async () => {
    const calls: string[] = [];
    const dead = (async (url: string) => {
      calls.push(url);
      throw new TypeError("Load failed");
    }) as unknown as typeof fetch;
    expect(await failureOf(dead)).toEqual(["failed", null]);
    expect(calls).toEqual(["/api/threads/new"]);
  });
});

describe("runFirstTest: the thread", () => {
  const link = { kind: "link" as const, url: "https://www.tiktok.com/@me/video/9" };
  it("a thread made here is handed back before the Test is sent", async () => {
    const { fetcher, calls } = fakeFetch();
    const made: string[] = [];
    await runFirstTest("aud1", link, fetcher, { made: (id) => made.push(`${id} after ${calls.length} calls`) });
    expect(made).toEqual(["th1 after 1 calls"]);
  });
  it("Try again: the kept thread is pinned again and tested in; no new thread", async () => {
    const { fetcher, calls } = fakeFetch();
    const made = vi.fn();
    await runFirstTest("aud1", link, fetcher, { id: "th1", made });
    expect(calls.map(([u]) => u)).toEqual(["/api/threads/th1", "/api/analyze"]);
    expect(JSON.parse(String(calls[1]![1]!.body))).toMatchObject({ thread_id: "th1" });
    expect(made).not.toHaveBeenCalled();
  });
  it("a kept thread that is gone (404): a new one, handed back", async () => {
    const { fetcher, calls } = fakeFetch();
    const made = vi.fn();
    await runFirstTest("aud1", link, fetcher, { id: "gone", made });
    expect(calls.map(([u]) => u)).toEqual(["/api/threads/gone", "/api/threads/new", "/api/threads/th1", "/api/analyze"]);
    expect(made).toHaveBeenCalledWith("th1");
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
  it("only the route's own 404 (`no_posts`) is no posts; any other 404 throws", async () => {
    const misrouted = (async () => new Response("<html>Not found</html>", { status: 404 })) as unknown as typeof fetch;
    await expect(latestPostUrl("tiktok", misrouted)).rejects.toThrow();
    const other = (async () => new Response(JSON.stringify({ error: "not_found" }), { status: 404 })) as unknown as typeof fetch;
    await expect(latestPostUrl("tiktok", other)).rejects.toThrow();
    const none = (async () => new Response(JSON.stringify({ error: "no_posts" }), { status: 404 })) as unknown as typeof fetch;
    expect(await latestPostUrl("tiktok", none)).toBeNull();
  });
  it("a 200 without a link throws", async () => {
    const empty = (async () => new Response("{}")) as unknown as typeof fetch;
    await expect(latestPostUrl("tiktok", empty)).rejects.toThrow();
  });
});
