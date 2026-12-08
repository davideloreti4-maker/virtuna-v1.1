// src/hooks/__tests__/use-turn-choice.test.ts
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { TURN_CHOICE_SETTLE_MS, useTurnChoice } from "@/hooks/use-turn-choice";

const posts = () => (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => [String(c[0]), JSON.parse(String((c[1] as RequestInit).body))]);

beforeEach(() => {
  vi.useFakeTimers();
  global.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(() => vi.useRealTimers());

describe("useTurnChoice (chat regenerate and edit §6.5)", () => {
  it("saves the last flip once flips have stopped for 600 ms", () => {
    const { result } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1", "q2"));
    act(() => result.current.save("q2", "q2"));
    act(() => vi.advanceTimersByTime(TURN_CHOICE_SETTLE_MS - 1));
    expect(posts()).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    expect(posts()).toEqual([["/api/threads/t1/turn-choice", { chosen: "q2", newest: "q2" }]]);
  });

  // #680 follow-up: the route refuses a flip made before a newer version was stored, so the flip names the
  // newest version the screen held when it was made.
  it("a flip carries the newest version the screen held when it was made", () => {
    const { result } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1", "q3"));
    act(() => result.current.flush());
    expect(posts()).toEqual([["/api/threads/t1/turn-choice", { chosen: "q1", newest: "q3" }]]);
  });

  it("leaving the chat sends what is pending to that chat at once", () => {
    const { result, rerender } = renderHook(({ id }) => useTurnChoice(id), { initialProps: { id: "t1" as string | null } });
    act(() => result.current.save("q1", "q2"));
    rerender({ id: "t2" });
    expect(posts()).toEqual([["/api/threads/t1/turn-choice", { chosen: "q1", newest: "q2" }]]);
  });

  it("unmounting sends what is pending; no chat, nothing", () => {
    const { result, unmount } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1", "q2"));
    unmount();
    expect(posts()).toHaveLength(1);
    const none = renderHook(() => useTurnChoice(null));
    act(() => none.result.current.save("q1", "q2"));
    act(() => vi.advanceTimersByTime(TURN_CHOICE_SETTLE_MS));
    expect(posts()).toHaveLength(1);
  });

  it("a cancelled flip is never sent: not when its 600 ms pass, not on unmount", () => {
    // A replacement cancels a flip still settling: sent after the replacement's new question, it would make
    // the older version current on reload.
    const { result, unmount } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1", "q2"));
    act(() => result.current.cancel());
    act(() => vi.advanceTimersByTime(TURN_CHOICE_SETTLE_MS * 2));
    expect(posts()).toEqual([]);
    unmount();
    expect(posts()).toEqual([]);
  });

  // final review 2026-12-08 (I1): a tab closed or put away within 600 ms of a flip still saves it.
  it("the page going away sends what is pending at once", () => {
    const { result, unmount } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1", "q2"));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(posts()).toEqual([["/api/threads/t1/turn-choice", { chosen: "q1", newest: "q2" }]]);
    act(() => vi.advanceTimersByTime(TURN_CHOICE_SETTLE_MS));
    expect(posts()).toHaveLength(1);
    unmount();
    expect(posts()).toHaveLength(1);
  });

  it("the page being hidden sends what is pending at once; shown again, nothing", () => {
    const visibility = vi.spyOn(document, "visibilityState", "get");
    try {
      const { result } = renderHook(() => useTurnChoice("t1"));
      act(() => result.current.save("q1", "q2"));
      visibility.mockReturnValue("visible");
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
      expect(posts()).toEqual([]);
      visibility.mockReturnValue("hidden");
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
      expect(posts()).toEqual([["/api/threads/t1/turn-choice", { chosen: "q1", newest: "q2" }]]);
    } finally {
      visibility.mockRestore();
    }
  });

  it("once unmounted, the page going away sends nothing more", () => {
    const { result, unmount } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1", "q2"));
    unmount();
    expect(posts()).toHaveLength(1);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(posts()).toHaveLength(1);
  });
});
