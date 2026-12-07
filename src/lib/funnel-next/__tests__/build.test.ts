import { describe, expect, it, vi } from "vitest";
import type { BuildState } from "@/lib/audience-next/build-state";
import { funnelBuildRequest, runFunnelBuild, type FunnelEvidence } from "../build";
import { PAY_FIRST_REFUSAL } from "../ip-bucket";

const sse = (...frames: [string, unknown][]) =>
  new Response(frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });

/** The frames, then a broken connection (a network cut mid-read). */
function breaking(...frames: [string, unknown][]): Response {
  const text = frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join("");
  let sent = false;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent) c.error(new TypeError("network"));
        else {
          sent = true;
          c.enqueue(new TextEncoder().encode(text));
        }
      },
    }),
  );
}

function listener() {
  const evidence: FunnelEvidence[] = [];
  const made: string[] = [];
  const phases: string[] = [];
  const states: BuildState[] = [];
  const state = (s: BuildState) => {
    states.push(s);
    phases.push(s.phase);
  };
  return { evidence, made, phases, states, on: { state, evidence: (e: FunnelEvidence) => evidence.push(e), made: (id: string) => made.push(id) } };
}

const answer = (res: () => Response) => (async () => res()) as unknown as typeof fetch;
const DONE: [string, unknown] = ["done", { audience: { id: "aud-1" }, reveal: null }];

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
    const fetcher = (async () => new Response(JSON.stringify(PAY_FIRST_REFUSAL), { status: 402 })) as unknown as typeof fetch;
    expect(await runFunnelBuild(REQUEST, listener().on, fetcher)).toEqual({ kind: "pay-first" });
  });
  it("a 402 hands the listener the state before the start, never a failure that blames the handle", async () => {
    const l = listener();
    await runFunnelBuild(REQUEST, l.on, answer(() => new Response(JSON.stringify(PAY_FIRST_REFUSAL), { status: 402 })));
    const last = l.states.at(-1)!;
    expect(last).toEqual(l.states[0]);
    expect(last.sentence).toBeNull();
    expect(last.lost).toBeUndefined();
  });
  it("an error frame with no readable message is ours, never lost: the route sends nothing after an error", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, answer(() => sse(["error", { retry: true }])))).toEqual({ kind: "ours", sentence: null });
  });
  it.each([500, 401])("a %i is ours, with no sentence, and says its status (a 401 is a session to make again)", async (status) => {
    expect(await runFunnelBuild(REQUEST, listener().on, answer(() => new Response("{}", { status })))).toEqual({ kind: "ours", sentence: null, status });
  });
  it("an error frame, then a broken connection: ours, never lost (the read stops at the error)", async () => {
    const said = "Attila couldn't load this account's videos right now.";
    const l = listener();
    expect(await runFunnelBuild(REQUEST, l.on, answer(() => breaking(["error", { message: said, retry: true }])))).toEqual({ kind: "ours", sentence: said });
    expect(l.states.at(-1)!.lost).toBeUndefined();
  });
  it("a thin read or an unreadable error, then a broken connection: unreadable, never lost", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, answer(() => breaking(["fallback", { reason: "thin", message: "m" }])))).toEqual({ kind: "unreadable" });
    expect(await runFunnelBuild(REQUEST, listener().on, answer(() => breaking(["error", { message: "m", unreadable: true }])))).toEqual({ kind: "unreadable" });
  });
  it("a stream that breaks before done is lost; after done the audience is made", async () => {
    const stage: [string, unknown] = ["stage", { name: "Reading your followers", status: "active" }];
    expect(await runFunnelBuild(REQUEST, listener().on, answer(() => breaking(stage)))).toEqual({ kind: "lost" });
    expect(await runFunnelBuild(REQUEST, listener().on, answer(() => breaking(stage, DONE)))).toEqual({ kind: "made", audienceId: "aud-1" });
  });
  it("an error frame after done: made (the audience exists)", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, answer(() => sse(DONE, ["error", { message: "late", retry: true }])))).toEqual({ kind: "made", audienceId: "aud-1" });
  });
  it("no word from the server is lost", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => { throw new TypeError("network"); }) as unknown as typeof fetch)).toEqual({ kind: "lost" });
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse()) as unknown as typeof fetch)).toEqual({ kind: "lost" });
  });
});

describe("runFunnelBuild: every way out tells the listener the read's last state (never a stale running)", () => {
  const ways: [string, typeof fetch, string, boolean][] = [
    ["the request throws", (async () => { throw new TypeError("network"); }) as unknown as typeof fetch, "failed", true],
    ["a 500", answer(() => new Response("{}", { status: 500 })), "failed", false],
    ["the stream breaks before done", answer(() => breaking(["stage", { name: "Reading your followers", status: "active" }])), "failed", true],
    ["the stream breaks after done", answer(() => breaking(DONE)), "done", false],
    ["the stream closes with no outcome", answer(() => sse()), "failed", true],
    ["an error frame", answer(() => sse(["error", { retry: true }])), "failed", false],
    ["made", answer(() => sse(DONE)), "done", false],
  ];
  it.each(ways)("%s", async (_name, fetcher, phase, lost) => {
    const l = listener();
    await runFunnelBuild(REQUEST, l.on, fetcher);
    const last = l.states.at(-1)!;
    expect(last.phase).toBe(phase);
    expect(last.lost === true).toBe(lost);
  });
});
