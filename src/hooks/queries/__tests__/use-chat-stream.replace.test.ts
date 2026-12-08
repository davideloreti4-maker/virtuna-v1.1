// @vitest-environment happy-dom
/**
 * Try again and Edit through the chat stream (spec 2026-12-07-chat-regenerate-edit §6.7): `replaces` and the
 * shown version (`chosen`) ride on the request; a refused replacement is quiet; a cut-off replacement's Retry
 * continues it without `replaces`. Only `fetch` is faked.
 */
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { encodeSSE } from "@/test/fixtures/stage-events";

const sse = (frames: string[]) => {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        for (const f of frames) c.enqueue(encoder.encode(f));
        c.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
};
const bodies = () => (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)));
const CUT = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("useChatStream replace mode", () => {
  it("posts `replaces`, the skill and the shown version; keeps `replaces` until reset", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    result.current.chosenRef.current = "q1";
    await act(async () => void (await result.current.start("best time?", "tiktok", "hooks", { replaces: "q1" })));
    expect(bodies()[0]).toMatchObject({ ask: "best time?", skill: "hooks", replaces: "q1", chosen: "q1" });
    expect(result.current.replaces).toBe("q1");
    act(() => result.current.reset());
    expect(result.current.replaces).toBeNull();
  });

  it("a plain send carries the shown version only when there is one", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hi", "tiktok")));
    expect(bodies()[0]).not.toHaveProperty("chosen");
    expect(bodies()[0]).not.toHaveProperty("replaces");
    expect(result.current.replaces).toBeNull();
  });

  it("a resume never carries the shown version", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    result.current.chosenRef.current = "q1";
    await act(async () => void (await result.current.start("hooks", "tiktok", undefined, { resumeOf: CUT })));
    expect(bodies()[0]).not.toHaveProperty("chosen");
  });

  it("a replacement the route refuses (409) is quiet: no error, it ends as done", async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ error: "nothing to replace" }), { status: 409 })) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("best time?", "tiktok", undefined, { replaces: "q1" })));
    expect(result.current.error).toBeNull();
    expect(result.current.isDone).toBe(true);
  });

  it("a cut-off replacement's Retry continues it, without `replaces`", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(sse([encodeSSE("meta", { coldStart: false, turnId: CUT }), encodeSSE("error", { message: "x", resumable: true })]))
      .mockResolvedValueOnce(sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("best time?", "tiktok", undefined, { replaces: "q1" })));
    expect(result.current.cutOffTurnId).toBe(CUT);
    await act(async () => void (await result.current.retry()));
    expect(bodies()[1]).toMatchObject({ ask: "best time?", resumeOf: CUT });
    expect(bodies()[1]).not.toHaveProperty("replaces");
  });
});
