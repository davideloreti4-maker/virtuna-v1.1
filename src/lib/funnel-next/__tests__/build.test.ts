import { describe, expect, it, vi } from "vitest";
import { funnelBuildRequest, runFunnelBuild, type FunnelEvidence } from "../build";

const sse = (...frames: [string, unknown][]) =>
  new Response(frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });

function listener() {
  const evidence: FunnelEvidence[] = [];
  const made: string[] = [];
  const phases: string[] = [];
  return { evidence, made, phases, on: { state: (s: { phase: string }) => phases.push(s.phase), evidence: (e: FunnelEvidence) => evidence.push(e), made: (id: string) => made.push(id) } };
}

const REQUEST = funnelBuildRequest("nia.tests", "tiktok", true, "grow");

describe("funnelBuildRequest", () => {
  it("card 2 picks the type, card 3 the goal; never a niche stand-in", () => {
    expect(REQUEST).toEqual({ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@nia.tests", nicheFallback: false });
    expect(funnelBuildRequest("zachking", "tiktok", false, "sell")).toMatchObject({ type: "target", goalIntent: "sell" });
  });
});

describe("runFunnelBuild", () => {
  it("made: the evidence for card 4, the audience id the moment done is read, then made", async () => {
    const l = listener();
    const fetcher = vi.fn(async () =>
      sse(
        ["stage", { name: "Reading your followers", status: "active" }],
        ["evidence", { handle: "nia.tests", displayName: "Nia", avatarUrl: "https://x.example/a.jpg", followerCount: 12400, videos: [{ coverUrl: "https://x.example/c.jpg", views: 5 }] }],
        ["done", { audience: { id: "aud-1" }, reveal: null }],
      ),
    ) as unknown as typeof fetch;
    expect(await runFunnelBuild(REQUEST, l.on, fetcher)).toEqual({ kind: "made", audienceId: "aud-1" });
    expect(l.evidence).toEqual([{ handle: "nia.tests", name: "Nia", followers: 12400, picture: "https://x.example/a.jpg", covers: ["https://x.example/c.jpg"] }]);
    expect(l.made).toEqual(["aud-1"]);
    expect(l.phases.at(-1)).toBe("done");
    const [url, init] = (fetcher as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(url).toBe("/api/audiences/calibrate");
    expect(JSON.parse(String(init.body))).toEqual(REQUEST);
  });
  it("a thin read and a missing or private account are unreadable", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse(["fallback", { reason: "thin", message: "m" }])) as unknown as typeof fetch)).toEqual({ kind: "unreadable" });
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse(["error", { message: "m", retry: true, unreadable: true }])) as unknown as typeof fetch)).toEqual({ kind: "unreadable" });
  });
  it("a failure that is ours keeps the route's sentence", async () => {
    const said = "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse(["error", { message: said, retry: true, unreadable: false }])) as unknown as typeof fetch)).toEqual({ kind: "ours", sentence: said });
  });
  it("a 402 (a second build, or the IP's free builds used) is pay-first", async () => {
    const fetcher = (async () => new Response(JSON.stringify({ error: "free_build_cap" }), { status: 402 })) as unknown as typeof fetch;
    expect(await runFunnelBuild(REQUEST, listener().on, fetcher)).toEqual({ kind: "pay-first" });
  });
  it("no word from the server is lost", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => { throw new TypeError("network"); }) as unknown as typeof fetch)).toEqual({ kind: "lost" });
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse()) as unknown as typeof fetch)).toEqual({ kind: "lost" });
  });
});
