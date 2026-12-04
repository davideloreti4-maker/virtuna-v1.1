/** @vitest-environment happy-dom */
/**
 * use-guide — the hooks run for real through a real QueryClient; the one stand-in is `fetch` (the I/O
 * boundary). The funnel event is observed through the sink the app attaches (`setFunnelSink`). React Query
 * tells its observers on a scheduled tick, so an optimistic change is awaited (`waitFor`), not read at once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { setFunnelSink } from "@/lib/analytics/funnel-events";
import { GUIDE_KEY, useGuide, useGuideDetails } from "../use-guide";

let posts: unknown[];
let guide: Record<string, unknown>;
let events: Array<{ event: string; payload: unknown }>;
let client: QueryClient;
/** What the stubbed POST answers. */
let postStatus: number;

beforeEach(() => {
  posts = [];
  postStatus = 204;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  events = [];
  guide = { step: 1, dismissed: false, niche: "budget meals", nicheSource: "typed", tiktokHandle: "nia", platforms: ["tiktok"], goal: "growth", displayName: null, hasAudience: false, searchWords: "budget meals" };
  setFunnelSink((e) => events.push({ event: e.event, payload: e.payload }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "POST") {
        posts.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: postStatus });
      }
      return new Response(JSON.stringify(guide), { status: 200 });
    }),
  );
});

afterEach(() => {
  setFunnelSink(null);
  cleanup();
  vi.unstubAllGlobals();
});

/** One QueryClient per test (made in `beforeEach`), shared by every render of the wrapper. */
function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(QueryClientProvider, { client }, children);
}

const getCalls = () => vi.mocked(fetch).mock.calls.filter(([, init]) => (init?.method ?? "GET") === "GET").length;

describe("useGuide (the shared interface)", () => {
  it("reads the step; advance raises it by one, sends it, and fires guide_step", async () => {
    const { result } = renderHook(() => useGuide(), { wrapper });
    await waitFor(() => expect(result.current.step).toBe(1));
    act(() => result.current.advance());
    await waitFor(() => expect(result.current.step).toBe(2));
    expect(posts).toEqual([{ action: "reach", step: 2 }]);
    expect(events).toContainEqual({ event: "guide_step", payload: { step: 2 } });
  });

  it("advance from step 4 finishes (5) without a guide_step event", async () => {
    guide.step = 4;
    const { result } = renderHook(() => useGuide(), { wrapper });
    await waitFor(() => expect(result.current.step).toBe(4));
    act(() => result.current.advance());
    await waitFor(() => expect(result.current.step).toBe(5));
    // (The sink may also receive events buffered by earlier tests: assert on this step only.)
    expect(events).not.toContainEqual({ event: "guide_step", payload: { step: 5 } });
  });

  it("dismiss hides the guide at once and sends it", async () => {
    const { result } = renderHook(() => useGuideDetails(), { wrapper });
    await waitFor(() => expect(result.current.active).toBe(true));
    act(() => result.current.dismiss());
    await waitFor(() => expect(result.current.active).toBe(false));
    expect(posts).toEqual([{ action: "dismiss" }]);
  });
});

describe("useGuideDetails", () => {
  it("reach never lowers the step", async () => {
    guide.step = 3;
    const { result } = renderHook(() => useGuideDetails(), { wrapper });
    await waitFor(() => expect(result.current.read?.step).toBe(3));
    act(() => result.current.reach(2));
    expect(client.getQueryData<{ step: number }>(GUIDE_KEY)?.step).toBe(3);
    expect(result.current.read?.step).toBe(3);
    expect(posts).toEqual([]);
  });

  it("resume brings a dismissed guide back", async () => {
    guide.dismissed = true;
    const { result } = renderHook(() => useGuideDetails(), { wrapper });
    await waitFor(() => expect(result.current.read?.dismissed).toBe(true));
    act(() => result.current.resume());
    await waitFor(() => expect(result.current.active).toBe(true));
    expect(posts).toEqual([{ action: "resume" }]);
  });

  it("a failed read is no guide (null), never an error on screen", async () => {
    const failing = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", failing);
    const { result } = renderHook(() => useGuideDetails(), { wrapper });
    await waitFor(() => expect(failing).toHaveBeenCalled());
    await waitFor(() => expect(client.getQueryState(GUIDE_KEY)?.status).toBe("error"));
    expect(result.current.read).toBeNull();
    expect(result.current.active).toBe(false);
  });

  it("a refused send re-reads, and the step returns to the server's value", async () => {
    postStatus = 500;
    const { result } = renderHook(() => useGuideDetails(), { wrapper });
    await waitFor(() => expect(result.current.read?.step).toBe(1));
    expect(getCalls()).toBe(1);
    act(() => result.current.reach(2));
    expect(client.getQueryData<{ step: number }>(GUIDE_KEY)?.step).toBe(2); // optimistic first
    expect(posts).toEqual([{ action: "reach", step: 2 }]);
    await waitFor(() => expect(getCalls()).toBe(2));
    await waitFor(() => expect(result.current.read?.step).toBe(1));
  });

  it("a read in flight cannot overwrite an optimistic change", async () => {
    const { result } = renderHook(() => useGuideDetails(), { wrapper });
    await waitFor(() => expect(result.current.read?.step).toBe(1));
    let answer: (r: Response) => void = () => {};
    vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)));
    void client.invalidateQueries({ queryKey: GUIDE_KEY }); // a refetch starts, still answering step 1
    await waitFor(() => expect(getCalls()).toBe(2));
    act(() => result.current.reach(2));
    answer(new Response(JSON.stringify(guide), { status: 200 }));
    await waitFor(() => expect(result.current.read?.step).toBe(2));
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.read?.step).toBe(2);
  });

  it("a send that never reaches the server re-reads too", async () => {
    const { result } = renderHook(() => useGuideDetails(), { wrapper });
    await waitFor(() => expect(result.current.active).toBe(true));
    vi.mocked(fetch).mockImplementationOnce(async () => {
      throw new TypeError("network down");
    });
    act(() => result.current.dismiss());
    expect(client.getQueryData<{ dismissed: boolean }>(GUIDE_KEY)?.dismissed).toBe(true);
    await waitFor(() => expect(getCalls()).toBe(2));
    await waitFor(() => expect(result.current.active).toBe(true));
  });
});
