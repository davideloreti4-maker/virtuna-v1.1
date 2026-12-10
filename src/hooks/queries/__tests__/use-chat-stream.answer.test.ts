// @vitest-environment happy-dom
/**
 * An ask-back panel's answer through the chat stream (Part 2): `answer` rides on the request beside the visible
 * text; a plain send carries none; a cut-off answer turn's Retry continues it without `answer` (its question row
 * already holds it), while any other failure's Retry sends it again as it was made. Only `fetch` is faked.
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
const ANSWER = { askId: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", picks: [{ q: 0, options: [1] }] };

describe("useChatStream with a panel answer", () => {
  it("posts `answer` with the visible text as the ask, and no skill", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("Instagram", "tiktok", undefined, { answer: ANSWER })));
    expect(bodies()[0]).toMatchObject({ ask: "Instagram", answer: ANSWER });
    expect(bodies()[0]).not.toHaveProperty("skill");
  });

  it("a plain send carries no answer", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hi", "tiktok")));
    expect(bodies()[0]).not.toHaveProperty("answer");
  });

  it("a cut-off answer turn's Retry continues it without `answer`", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(sse([encodeSSE("meta", { coldStart: false, turnId: CUT }), encodeSSE("error", { message: "x", resumable: true })]))
      .mockResolvedValueOnce(sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("Instagram", "tiktok", undefined, { answer: ANSWER })));
    expect(result.current.cutOffTurnId).toBe(CUT);
    await act(async () => void (await result.current.retry()));
    expect(bodies()[1]).toMatchObject({ ask: "Instagram", resumeOf: CUT });
    expect(bodies()[1]).not.toHaveProperty("answer");
  });

  it("any other failure's Retry sends the answer again", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockResolvedValueOnce(sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("Instagram", "tiktok", undefined, { answer: ANSWER })));
    await act(async () => void (await result.current.retry()));
    expect(bodies()[1]).toMatchObject({ ask: "Instagram", answer: ANSWER });
  });
});
