// @vitest-environment happy-dom
/**
 * useChatStream and turn durability (spec 2026-12-07-chat-turn-durability §4.1, §4.2, §4.5, §4.6):
 * every send carries a fresh turn id; Stop tells the server BEFORE it drops the request (else the
 * server takes the disconnect for the creator leaving and finishes the turn); a turn the route cut
 * off reads one plain line, and its Retry continues it (`resumeOf`) instead of asking again.
 *
 * The real hook; the network is the only stand-in (`fetch`, answered with SSE bodies written here).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { encodeSSE } from "@/test/fixtures/stage-events";
import { forgetResumesSent, resumeSent } from "@/lib/thread-next/resumes-sent";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A chat response that sends `meta` and one token, then stays open until its request aborts. */
function openStream(signal: AbortSignal): Response {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(encodeSSE("meta", { coldStart: false })));
        c.enqueue(enc.encode(encodeSSE("token", { delta: "Post three times " })));
        signal.addEventListener("abort", () => c.error(Object.assign(new Error("aborted"), { name: "AbortError" })));
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
}

/** A chat response of these frames, then closed. */
const frames = (...f: string[]) =>
  new Response(f.join(""), { status: 200, headers: { "Content-Type": "text/event-stream" } });

beforeEach(() => vi.restoreAllMocks());
afterEach(() => forgetResumesSent());

describe("useChatStream — turn id, Stop and the cut-off copy", () => {
  it("sends a fresh uuid turnId, and resumeOf when asked", async () => {
    const bodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(encodeSSE("done", {}), { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok")));
    await act(async () => void (await result.current.start("hooks", "tiktok", undefined, { resumeOf: "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11" })));
    expect(bodies[0]!.turnId).toMatch(UUID);
    expect(bodies[1]!.turnId).not.toBe(bodies[0]!.turnId);
    expect(bodies[1]!.resumeOf).toBe("0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11");
  });

  it("Stop marks stopped at once, tells the server, THEN aborts the request", async () => {
    const events: string[] = [];
    let turnId = "";
    global.fetch = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/api/tools/chat/stop")) {
        events.push(`stop:${JSON.parse(String(init?.body)).turnId}`);
        return new Response(null, { status: 204 });
      }
      turnId = JSON.parse(String(init?.body)).turnId;
      init!.signal!.addEventListener("abort", () => events.push("abort"));
      return openStream(init!.signal!);
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    act(() => void result.current.start("how often should I post?", "tiktok"));
    await waitFor(() => expect(result.current.streamingText).toBe("Post three times "));
    act(() => result.current.stop());
    expect(result.current.isStopped).toBe(true);
    await waitFor(() => expect(events).toEqual([`stop:${turnId}`, "abort"]));
  });

  it("shows the plain cut-off line, never the server's error text", async () => {
    global.fetch = vi.fn(async () =>
      new Response(encodeSSE("error", { message: "DashScope 500: InternalError.Algo" }), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    ) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok")));
    await waitFor(() => expect(result.current.error).toBe("The answer was cut off."));
  });
});

describe("useChatStream — what Stop leaves", () => {
  it("frames that arrive between Stop and the abort are dropped: the turn shows what was on screen at Stop", async () => {
    const enc = new TextEncoder();
    let push: (frame: string) => void = () => {};
    let tell: () => void = () => {};
    let aborted = false;
    global.fetch = vi.fn((url: unknown, init?: RequestInit) => {
      // The stop call answers only when the test says so: the request is still open meanwhile.
      if (String(url).endsWith("/api/tools/chat/stop")) return new Promise<Response>((r) => (tell = () => r(new Response(null, { status: 204 }))));
      const signal = init!.signal!;
      return Promise.resolve(
        new Response(
          new ReadableStream({
            start(c) {
              push = (frame) => c.enqueue(enc.encode(frame));
              push(encodeSSE("token", { delta: "Post three times " }));
              signal.addEventListener("abort", () => {
                aborted = true;
                c.error(Object.assign(new Error("aborted"), { name: "AbortError" }));
              });
            },
          }),
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        ),
      );
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    act(() => void result.current.start("how often should I post?", "tiktok"));
    await waitFor(() => expect(result.current.streamingText).toBe("Post three times "));

    act(() => result.current.stop());
    // The server has not heard yet, so the request is still open and still sending.
    await act(async () => {
      push(encodeSSE("token", { delta: "a week." }));
      push(encodeSSE("error", { message: "late" }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(aborted).toBe(false);
    expect(result.current.streamingText).toBe("Post three times ");
    expect(result.current.error).toBeNull();

    await act(async () => tell());
    await waitFor(() => expect(aborted).toBe(true));
    expect(result.current.isStopped).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.streamingText).toBe("Post three times ");
  });

  it("a stop call that never answers holds the abort no longer than its bound", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let aborted = false;
      global.fetch = vi.fn((url: unknown, init?: RequestInit) => {
        if (String(url).endsWith("/api/tools/chat/stop")) return new Promise<Response>(() => {});
        init!.signal!.addEventListener("abort", () => (aborted = true));
        return new Promise<Response>(() => {});
      }) as unknown as typeof fetch;
      const { result } = renderHook(() => useChatStream());
      act(() => void result.current.start("how often should I post?", "tiktok"));
      act(() => result.current.stop());
      await act(async () => void (await vi.advanceTimersByTimeAsync(1400)));
      expect(aborted).toBe(false);
      await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
      expect(aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useChatStream — Retry on a turn the route cut off continues it", () => {
  const CUT = "5b0c3a7e-2d4f-4e1a-9b8c-7d6e5f4a3b2c";

  it("Retry after a resumable error frame sends the same ask, chip and riders naming the cut-off turn (the id the meta frame gave), with a fresh id", async () => {
    const bodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? frames(encodeSSE("meta", { coldStart: false, turnId: CUT }), encodeSSE("token", { delta: "Part " }), encodeSSE("error", { message: "The answer was cut off.", resumable: true }))
        : frames(encodeSSE("done", {}));
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("give me hooks for leg day", "tiktok", "hooks", { anchor: "leg day" })));
    expect(result.current.error).toBe("The answer was cut off.");
    expect(result.current.cutOffTurnId).toBe(CUT);

    await act(async () => void (await result.current.retry()));
    expect(bodies).toHaveLength(2);
    // The chip and its rider ride along: the route keeps them only when no card had landed (Minor 3).
    expect(bodies[1]).toEqual({ ask: "give me hooks for leg day", platform: "tiktok", turnId: expect.stringMatching(UUID), resumeOf: CUT, skill: "hooks", anchor: "leg day" });
    expect(bodies[1]!.turnId).not.toBe(bodies[0]!.turnId);
    expect(result.current.error).toBeNull();
    expect(result.current.resumeOf).toBe(CUT);
  });

  it("…and a resume that is itself cut off continues from ITS turn, not the first one", async () => {
    const bodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      // The route echoes the id the client sent.
      return bodies.length < 3
        ? frames(encodeSSE("meta", { coldStart: false, turnId: body.turnId }), encodeSSE("error", { message: "The answer was cut off.", resumable: true }))
        : frames(encodeSSE("done", {}));
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok")));
    await act(async () => void (await result.current.retry()));
    await act(async () => void (await result.current.retry()));
    expect(bodies[1]!.resumeOf).toBe(bodies[0]!.turnId);
    expect(bodies[2]!.resumeOf).toBe(bodies[1]!.turnId);
  });

  it("an error frame the route did not mark resumable (no cut-off row saved, or dispatch off) is a plain failure: Retry asks again as it was asked (Minor 2)", async () => {
    const bodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? frames(encodeSSE("meta", { coldStart: false, turnId: CUT }), encodeSSE("error", { message: "The answer was cut off." }))
        : frames(encodeSSE("done", {}));
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok", "hooks")));
    expect(result.current.error).toBe("The answer was cut off.");
    expect(result.current.cutOffTurnId).toBeNull();
    await act(async () => void (await result.current.retry()));
    expect(bodies[1]).not.toHaveProperty("resumeOf");
    expect({ ...bodies[1], turnId: null }).toEqual({ ...bodies[0], turnId: null });
  });

  it("Retry after a refused request (no error frame) asks again as it was asked: no resumeOf", async () => {
    const bodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ error: "boom" }), { status: 500 });
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok", "hooks")));
    await act(async () => void (await result.current.retry()));
    expect(bodies[1]).not.toHaveProperty("resumeOf");
    expect({ ...bodies[1], turnId: null }).toEqual({ ...bodies[0], turnId: null });
  });

  it("a resume the route refuses (409) is quiet: no error, and it ends as done so the thread is read again; its turn's Retry the rest goes", async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ error: "nothing to resume" }), { status: 409 })) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok", undefined, { resumeOf: CUT })));
    expect(result.current.error).toBeNull();
    expect(result.current.isStreaming).toBe(false);
    expect(result.current.isDone).toBe(true);
    expect(resumeSent(CUT)).toBe(true);
  });

  it.each([
    ["a server error", async () => new Response(JSON.stringify({ error: "boom" }), { status: 500 })],
    ["the network", async () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("a resume that fails on %s is forgotten, so the stored turn decides again (its Retry the rest comes back)", async (_name, answer) => {
    global.fetch = vi.fn(answer) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok", undefined, { resumeOf: CUT })));
    expect(result.current.error).not.toBeNull();
    expect(resumeSent(CUT)).toBe(false);
  });

  it("a resume stopped by the creator is not forgotten (the route already holds its marker)", async () => {
    global.fetch = vi.fn(async (url: unknown, init?: RequestInit) =>
      String(url).endsWith("/api/tools/chat/stop") ? new Response(null, { status: 204 }) : openStream(init!.signal!),
    ) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    act(() => void result.current.start("hooks", "tiktok", undefined, { resumeOf: CUT }));
    await waitFor(() => expect(result.current.streamingText).toBe("Post three times "));
    act(() => result.current.stop());
    await waitFor(() => expect((global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(resumeSent(CUT)).toBe(true);
  });

  it("a fresh ask refused with 409 is still an error (only a resume is quiet)", async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ error: "Conflict" }), { status: 409 })) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok")));
    expect(result.current.error).toBe("Conflict");
    expect(result.current.isDone).toBe(false);
  });
});
