/** @vitest-environment happy-dom */
/**
 * A video link that could not be read (spec 2026-12-07 §4) reaches the glass as its CAUSE.
 *
 * The route ends the run with one `error` frame `{ error, cause }`. The hook used to copy the raw
 * message into `error`, so the composer's Test turn could never name a cause and always fell back to
 * "A private, deleted or region-locked post will do that." `fetch` is the only stand-in (a real I/O
 * boundary); the hook's frame parser, its dispatch and run-failure.ts run for real.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

import { useAnalysisStream, type AnalysisStreamInput } from "@/hooks/queries/use-analysis-stream";
import { RUN_FAILURE_SENTINEL, runErrorCopy } from "@/lib/net/run-failure";
import { encodeSSE } from "@/test/fixtures/stage-events";

vi.mock("next/navigation", () => ({ useParams: () => ({}) }));

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return React.createElement(QueryClientProvider, { client: qc }, children);
}

const INPUT: AnalysisStreamInput = {
  input_mode: "video_url",
  content_type: "video",
  video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/",
};

function respondWithFrames(frames: string[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const f of frames) controller.enqueue(encoder.encode(f));
      controller.close();
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })),
  );
}

async function runAndSettle(start: (i: AnalysisStreamInput) => Promise<void>) {
  await act(async () => {
    await start(INPUT).catch(() => {});
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("an error frame from a link whose video could not be read", () => {
  it("keeps the cause as its sentinel, so the failed turn reads the spec's words", async () => {
    respondWithFrames([
      encodeSSE("started", { id: "an-1" }),
      encodeSSE("error", {
        error: "We couldn’t open that reel. It may be private or deleted. Nothing was charged.",
        cause: "reelUnavailable",
      }),
    ]);
    const { result } = renderHook(() => useAnalysisStream(), { wrapper });
    await runAndSettle(result.current.start);

    expect(result.current.phase).toBe("error");
    expect(result.current.error).toBe(RUN_FAILURE_SENTINEL.reelUnavailable);
    const copy = runErrorCopy(result.current.error, "test");
    expect(`${copy.headline} ${copy.body}`).toBe(
      "We couldn’t open that reel. It may be private or deleted. Nothing was charged.",
    );
  });

  it("a frame with no cause keeps its message, as before", async () => {
    respondWithFrames([
      encodeSSE("started", { id: "an-1" }),
      encodeSSE("error", { error: "Couldn’t finish that read. Nothing was charged.", cause: null }),
    ]);
    const { result } = renderHook(() => useAnalysisStream(), { wrapper });
    await runAndSettle(result.current.start);

    expect(result.current.error).toBe("Couldn’t finish that read. Nothing was charged.");
  });

  it("a cause this client does not know is not trusted: the message stands", async () => {
    respondWithFrames([encodeSSE("error", { error: "Something new went wrong.", cause: "somethingNew" })]);
    const { result } = renderHook(() => useAnalysisStream(), { wrapper });
    await runAndSettle(result.current.start);

    expect(result.current.error).toBe("Something new went wrong.");
  });
});
