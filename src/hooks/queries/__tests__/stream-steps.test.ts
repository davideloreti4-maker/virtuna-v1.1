// @vitest-environment happy-dom
/**
 * Every stream the composer's live turn is built from keeps its run's steps (spec 2026-12-07 §3): each
 * `run-step` frame drawn as it lands, upserted by id, a malformed one dropped while the run goes on. A run
 * let go (a thread switch; the account read's reset; the composer unmounting as the creator leaves /home)
 * is handed over with the steps it reached, and when a left-run sink takes it, every later step is
 * written there and nothing is drawn; its end ends the sink. The chat's own live line (`step` frames) is
 * not touched. The real hooks; the network is the only stand-in (an SSE body the test writes into).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { useIdeasStream } from "@/hooks/queries/use-ideas-stream";
import { useHooksStream } from "@/hooks/queries/use-hooks-stream";
import { useScriptStream } from "@/hooks/queries/use-script-stream";
import { useRemixStream } from "@/hooks/queries/use-remix-stream";
import { useExploreStream } from "@/hooks/queries/use-explore-stream";
import { useAccountReadStream } from "@/hooks/queries/use-account-read-stream";
import type { LeftRunHandoff, StreamHookOptions } from "@/hooks/queries/use-let-go-run";
import type { LeftRunSink } from "@/lib/thread-next/left-runs";
import type { RunStep } from "@/lib/tools/run-steps";

type Body = { push: (event: string, data: unknown) => void; end: () => void };
/** The latest request's body. */
let push: Body["push"] = () => {};
let end: Body["end"] = () => {};
/** Every request's body, in the order they were made (a run let go, then the next run). */
let bodies: Body[] = [];

beforeEach(() => {
  bodies = [];
  global.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const own: Body = {
          push: (event, data) => {
            try {
              controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
            } catch {
              /* already ended */
            }
          },
          end: () => {
            try {
              controller.close();
            } catch {
              /* already ended */
            }
          },
        };
        bodies.push(own);
        push = own.push;
        end = own.end;
        init?.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
      },
    });
    return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
  }) as typeof fetch;
});

interface Stepped {
  steps: RunStep[];
  isStreaming: boolean;
}
type Entry = { name: string; use: (o: StreamHookOptions) => Stepped; start: (h: never) => Promise<void>; leave: (h: never) => void };
const STREAMS: Entry[] = [
  { name: "chat", use: (o) => useChatStream(o), start: ((h: ReturnType<typeof useChatStream>) => h.start("what should I post?", "tiktok")) as never, leave: ((h: ReturnType<typeof useChatStream>) => h.detach()) as never },
  { name: "ideas", use: (o) => useIdeasStream(o), start: ((h: ReturnType<typeof useIdeasStream>) => h.start("gym myths", "tiktok")) as never, leave: ((h: ReturnType<typeof useIdeasStream>) => h.detach()) as never },
  { name: "hooks", use: (o) => useHooksStream(o), start: ((h: ReturnType<typeof useHooksStream>) => h.start("meal prep", "tiktok")) as never, leave: ((h: ReturnType<typeof useHooksStream>) => h.detach()) as never },
  { name: "script", use: (o) => useScriptStream(o), start: ((h: ReturnType<typeof useScriptStream>) => h.start("meal prep", "tiktok")) as never, leave: ((h: ReturnType<typeof useScriptStream>) => h.detach()) as never },
  { name: "remix", use: (o) => useRemixStream(o), start: ((h: ReturnType<typeof useRemixStream>) => h.start("https://www.tiktok.com/@x/video/1", "tiktok")) as never, leave: ((h: ReturnType<typeof useRemixStream>) => h.detach()) as never },
  { name: "explore", use: (o) => useExploreStream(o), start: ((h: ReturnType<typeof useExploreStream>) => h.start({ niche: "fitness" })) as never, leave: ((h: ReturnType<typeof useExploreStream>) => h.detach()) as never },
  { name: "account", use: (o) => useAccountReadStream(o), start: ((h: ReturnType<typeof useAccountReadStream>) => h.start({ persist: true })) as never, leave: ((h: ReturnType<typeof useAccountReadStream>) => h.reset()) as never },
];

const FIND = { id: "find", words: "Looking through proven videos", status: "active" };
const FOUND = { id: "find", words: "Looked through proven videos", status: "done" };
const PICKED = { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } };

async function tick() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
}

describe("chat stream: Stop", () => {
  it("after Stop no step is drawn or handed anywhere, though the request is still read until the route hears", async () => {
    // The stop call is held, so the run's request stays open (Stop aborts it only once the route has
    // heard, `STOP_TELL_MS` at most): the frames that still arrive in that window are the ones under test.
    const base = global.fetch;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("/api/tools/chat/stop") ? new Promise<Response>(() => {}) : base(input, init),
    ) as typeof fetch;
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const { result } = renderHook(() => useChatStream({ onLeave: () => sink }));
    act(() => {
      void result.current.start("what should I post?", "tiktok");
    });
    await tick();
    push("run-step", FIND);
    await tick();
    expect(result.current.steps).toEqual([FIND]);
    act(() => result.current.stop());
    push("run-step", FOUND);
    await tick();
    expect(result.current.steps).toEqual([FIND]);
    expect(sink.steps).not.toHaveBeenCalled();
  });

  // Final review (C10): a stopped run is not let go. A thread switch (`detach`) or leaving /home (unmount)
  // right after Stop, while the request is still open, hands it to no left run: no step reaches one.
  it.each([
    ["a thread switch", "detach"],
    ["leaving /home", "unmount"],
  ] as const)("Stop, then %s: never handed to a left run, and no later step reaches one", async (_what, how) => {
    const base = global.fetch;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("/api/tools/chat/stop") ? new Promise<Response>(() => {}) : base(input, init),
    ) as typeof fetch;
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const onLeave = vi.fn((_handoff: LeftRunHandoff) => sink);
    const { result, unmount } = renderHook(() => useChatStream({ onLeave }));
    act(() => {
      void result.current.start("what should I post?", "tiktok");
    });
    await tick();
    push("run-step", FIND);
    await tick();
    act(() => result.current.stop());
    if (how === "detach") act(() => result.current.detach());
    else unmount();
    push("run-step", FOUND);
    push("run-step", PICKED);
    await tick();
    expect(onLeave).not.toHaveBeenCalled();
    expect(sink.steps).not.toHaveBeenCalled();
    expect(sink.end).not.toHaveBeenCalled();
  });

  it("the chat's live line (`step` frames) is untouched: it still names what the chat is doing", async () => {
    const { result } = renderHook(() => useChatStream({}));
    act(() => {
      void result.current.start("what should I post?", "tiktok");
    });
    await tick();
    push("step", { id: "1:0", kind: "web", status: "active", detail: "best time to post" });
    await tick();
    expect(result.current.step).toEqual({ kind: "web", detail: "best time to post" });
    expect(result.current.steps).toEqual([]);
    end();
    await tick();
  });
});

describe.each(STREAMS)("$name stream: the run's steps", ({ use, start, leave }) => {
  it("draws each step frame as it lands, upserted by id; a malformed one is dropped and the run goes on", async () => {
    const { result } = renderHook(() => use({}));
    act(() => {
      void start(result.current as never);
    });
    await waitFor(() => expect(result.current.isStreaming).toBe(true));
    await tick();
    push("run-step", FIND);
    await tick();
    expect(result.current.steps).toEqual([FIND]);
    push("run-step", { id: "x" });
    push("run-step", "garbage");
    push("run-step", FOUND);
    push("run-step", PICKED);
    await tick();
    expect(result.current.steps).toEqual([FOUND, PICKED]);
    end();
    await tick();
    expect(result.current.isStreaming).toBe(false);
    expect(result.current.steps).toEqual([FOUND, PICKED]);
  });

  it("let go into a left run: handed the steps it reached, writes every later one there, draws nothing; its end ends it", async () => {
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const onLeave = vi.fn((_handoff: LeftRunHandoff) => sink);
    const { result } = renderHook(() => use({ onLeave }));
    act(() => {
      void start(result.current as never);
    });
    await tick();
    push("run-step", FIND);
    await tick();
    act(() => leave(result.current as never));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave.mock.calls[0]![0].steps).toEqual([FIND]);
    expect(typeof onLeave.mock.calls[0]![0].startedAt).toBe("number");
    push("run-step", FOUND);
    push("stage", { name: "Generating", status: "active" });
    await tick();
    expect(sink.steps).toHaveBeenLastCalledWith([FOUND]);
    expect(result.current.steps.some((s) => s.status === "done")).toBe(false);
    end();
    await tick();
    expect(sink.end).toHaveBeenCalledTimes(1);
  });

  it("unmounted mid-run (the creator leaves /home): handed to its left run, which takes every later step", async () => {
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const onLeave = vi.fn((_handoff: LeftRunHandoff) => sink);
    const { result, unmount } = renderHook(() => use({ onLeave }));
    act(() => {
      void start(result.current as never);
    });
    await tick();
    push("run-step", FIND);
    await tick();
    unmount();
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave.mock.calls[0]![0].steps).toEqual([FIND]);
    push("run-step", FOUND);
    push("run-step", PICKED);
    await tick();
    expect(sink.steps).toHaveBeenLastCalledWith([FOUND, PICKED]);
    end();
    await tick();
    expect(sink.end).toHaveBeenCalledTimes(1);
  });

  it("let go with nowhere to write: reads to the end, draws nothing, throws nothing", async () => {
    const { result } = renderHook(() => use({}));
    act(() => {
      void start(result.current as never);
    });
    await tick();
    act(() => leave(result.current as never));
    push("run-step", FOUND);
    end();
    await tick();
    expect(result.current.steps.some((s) => s.status === "done")).toBe(false);
  });
});

// Final review (C9): a run let go keeps only its steps. Every other frame it still sends (a stage, the
// chat's meta and words) is dropped by the per-frame gate, so it never reaches the next run on the same
// hook, whose stages, turn id and words share the hook's refs.
describe("a run let go: its other frames never reach the next run on the same hook", () => {
  it("chat: the left run's stage, meta and token frames leave the next run's stages, turn id and words alone", async () => {
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const { result } = renderHook(() => useChatStream({ onLeave: () => sink }));
    act(() => {
      void result.current.start("first ask", "tiktok");
    });
    await tick();
    const left = bodies[0]!;
    left.push("run-step", FIND);
    await tick();
    act(() => result.current.detach());
    left.push("stage", { name: "Finding proven outliers", status: "active" });
    left.push("meta", { coldStart: true, turnId: "turn-left" });
    left.push("token", { delta: "Left words." });
    await tick();

    act(() => {
      void result.current.start("second ask", "tiktok");
    });
    await tick();
    const next = bodies[1]!;
    const nextTurn = result.current.turnId;
    expect(nextTurn).not.toBe("turn-left");
    // The left run goes on while the next one runs.
    left.push("stage", { name: "Generating", status: "active" });
    left.push("meta", { coldStart: true, turnId: "turn-left-again" });
    left.push("token", { delta: " More left words." });
    left.push("run-step", FOUND);
    await tick();
    expect(result.current.stages).toEqual([]);
    expect(result.current.turnId).toBe(nextTurn);
    expect(result.current.streamingText).toBe("");
    expect(result.current.coldStart).toBe(false);
    expect(result.current.steps).toEqual([]);
    expect(sink.steps).toHaveBeenLastCalledWith([FOUND]);

    // The next run's own frames: only its own.
    next.push("stage", { name: "Searching", status: "active" });
    next.push("token", { delta: "Second words." });
    await tick();
    expect(result.current.stages).toEqual([{ name: "Searching", status: "active" }]);
    expect(result.current.streamingText).toBe("Second words.");
    expect(result.current.turnId).toBe(nextTurn);
    left.end();
    next.end();
    await tick();
  });

  it.each([
    ["hooks", (o: StreamHookOptions) => useHooksStream(o)],
    ["ideas", (o: StreamHookOptions) => useIdeasStream(o)],
  ] as const)("%s: the left run's stage frames leave the next run's stages alone", async (_name, use) => {
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const { result } = renderHook(() => use({ onLeave: () => sink }));
    act(() => {
      void result.current.start("meal prep", "tiktok");
    });
    await tick();
    const left = bodies[0]!;
    left.push("stage", { name: "Finding proven outliers", status: "active" });
    await tick();
    expect(result.current.stages).toEqual([{ name: "Finding proven outliers", status: "active" }]);
    act(() => result.current.detach());
    left.push("stage", { name: "Finding proven outliers", status: "done" });
    await tick();

    act(() => {
      void result.current.start("gym myths", "tiktok");
    });
    await tick();
    const next = bodies[1]!;
    expect(result.current.stages).toEqual([]);
    // The left run goes on while the next one runs.
    left.push("stage", { name: "Generating", status: "active" });
    left.push("run-step", FIND);
    await tick();
    expect(result.current.stages).toEqual([]);
    expect(result.current.steps).toEqual([]);
    expect(sink.steps).toHaveBeenLastCalledWith([FIND]);

    next.push("stage", { name: "Finding proven outliers", status: "active" });
    await tick();
    expect(result.current.stages).toEqual([{ name: "Finding proven outliers", status: "active" }]);
    left.end();
    next.end();
    await tick();
  });
});
