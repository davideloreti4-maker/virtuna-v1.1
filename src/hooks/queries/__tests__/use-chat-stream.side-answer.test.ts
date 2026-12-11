// @vitest-environment happy-dom
/**
 * The side question's answer, live (Part 2 follow-up, Task 13): the route marks a routed run whose message also asks a
 * question on its `predispatch` frame (`sideAnswer: true`); the stream marks the text it builds from the token frames,
 * so the live turn (`[...streamingBlocks, ...toBlocks()]`, as the composer builds it) draws the answer under the cards
 * the same way the stored turn does. Only `fetch` is faked; the hook and `partsOf` are real.
 */
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { partsOf } from "@/lib/thread-next/answer-parts";
import { encodeSSE } from "@/test/fixtures/stage-events";
import { idea } from "@/components/thread-next/__tests__/fixtures/answers";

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
const TURN = "7a1c2e30-4b5d-4c6e-8f70-1a2b3c4d5e6f";
const ANSWER = "Post four or five times a week. Keep the days steady.";
const run = (predispatch: Record<string, unknown>) => [
  encodeSSE("meta", { coldStart: false, turnId: TURN }),
  encodeSSE("predispatch", predispatch),
  encodeSSE("dispatch", { skill: "ideas" }),
  encodeSSE("block", { block: idea("Flour on the counter") }),
  encodeSSE("block", { block: idea("The first loaf of the day") }),
  encodeSSE("token", { delta: "Post four or five times a week. " }),
  encodeSSE("token", { delta: "Keep the days steady." }),
  encodeSSE("done", {}),
];

describe("useChatStream, the side question's answer", () => {
  it("a predispatch marked sideAnswer marks the streamed text, and the live turn draws it after the cards", async () => {
    global.fetch = vi.fn(async () => sse(run({ skill: "ideas", certain: true, sideAnswer: true }))) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("ideas for my bakery, and how often should I post?", "tiktok")));
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: ANSWER, sideAnswer: true } }]);
    const parts = partsOf([...result.current.streamingBlocks, ...result.current.toBlocks()]);
    expect(parts.map((p) => p.kind)).toEqual(["ideas", "text"]);
    expect(parts[1]).toEqual({ kind: "text", index: 2, text: ANSWER, closing: true });
  });

  it("a predispatch without it: the streamed text is today's block, and the run's turn shows only its cards", async () => {
    global.fetch = vi.fn(async () => sse(run({ skill: "ideas", certain: true }))) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("ideas for my bakery", "tiktok")));
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: ANSWER } }]);
    expect(partsOf([...result.current.streamingBlocks, ...result.current.toBlocks()]).map((p) => p.kind)).toEqual(["ideas"]);
  });

  it("the mark is the run's own: the next run starts without it", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(sse(run({ skill: "ideas", certain: true, sideAnswer: true })))
      .mockResolvedValueOnce(sse(run({ skill: "ideas", certain: true }))) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("ideas for my bakery, and how often should I post?", "tiktok")));
    await act(async () => void (await result.current.start("more ideas", "tiktok")));
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: ANSWER } }]);
  });
});
