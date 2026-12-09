// @vitest-environment happy-dom
/**
 * useChatStream and the chat's steps (spec 2026-12-07-chat-step-progress §4.5, §4.6): the latest active step
 * is the one the turn shows; it clears on done, on the stream's end and on Stop. Flag on, the words written
 * before a card go when the card lands, as the save drops them. The network (`fetch`) is the only stand-in.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { encodeSSE } from "@/test/fixtures/stage-events";

/** A chat response whose frames the test sends one by one; `close` ends it. */
function controlled() {
  const enc = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return {
    response: new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    push: (event: string, data: unknown) => ctl.enqueue(enc.encode(encodeSSE(event, data))),
    close: () => ctl.close(),
  };
}

function mount(chat: ReturnType<typeof controlled>) {
  global.fetch = vi.fn(async (url: unknown) =>
    String(url).endsWith("/api/tools/chat/stop") ? new Response(null, { status: 204 }) : chat.response,
  ) as unknown as typeof fetch;
  const hook = renderHook(() => useChatStream());
  let running: Promise<unknown> = Promise.resolve();
  act(() => void (running = hook.result.current.start("q", "tiktok")));
  return { ...hook, running: () => running };
}

beforeEach(() => vi.restoreAllMocks());

describe("useChatStream — steps", () => {
  it("shows the latest active step, with its words once they come, and falls back as steps end", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("meta", { coldStart: false });
    chat.push("step", { id: "1:0", kind: "web", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web" }));
    chat.push("step", { id: "1:0", kind: "web", detail: "TikTok max length", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web", detail: "TikTok max length" }));
    chat.push("step", { id: "1:1", kind: "library", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "library" }));
    chat.push("step", { id: "1:1", kind: "library", status: "done" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web", detail: "TikTok max length" }));
    chat.push("step", { id: "1:0", kind: "web", status: "done" });
    await waitFor(() => expect(result.current.step).toBeNull());
    chat.close();
    await act(async () => void (await running()));
  });

  it("ignores a malformed step frame", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("step", { id: "1:0", kind: "skill", status: "active" });
    chat.push("token", { delta: "ok" });
    await waitFor(() => expect(result.current.streamingText).toBe("ok"));
    expect(result.current.step).toBeNull();
    chat.close();
    await act(async () => void (await running()));
  });

  it("clears the step when the stream ends, even with no done for it", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("step", { id: "2:0", kind: "card", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "card" }));
    chat.push("done", {});
    chat.close();
    await act(async () => void (await running()));
    expect(result.current.step).toBeNull();
  });

  it("clears the step when the turn breaks (an error frame, no done for the step or the stream)", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("step", { id: "1:0", kind: "page", detail: "example.com", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "page", detail: "example.com" }));
    chat.push("error", { message: "boom", resumable: true });
    chat.close();
    await act(async () => void (await running()));
    expect(result.current.error).not.toBeNull();
    expect(result.current.step).toBeNull();
  });

  it("clears the step at Stop", async () => {
    const chat = controlled();
    const { result } = mount(chat);
    chat.push("meta", { coldStart: false, turnId: "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11" });
    chat.push("step", { id: "1:0", kind: "web", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web" }));
    act(() => result.current.stop());
    expect(result.current.step).toBeNull();
  });

  it("flag on: once a card lands, toBlocks drops the words written before it", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("token", { delta: "Here is the comparison:" });
    chat.push("block", { block: { type: "composed-card", props: {} } });
    chat.push("token", { delta: "\n\nLead with the cost." });
    chat.push("done", {});
    chat.close();
    await act(async () => void (await running()));
    expect(result.current.streamingText).toBe("Here is the comparison:\n\nLead with the cost.");
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: "Lead with the cost." } }]);
  });

  it("flag on: a block that is not a card (sources) keeps the words", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("token", { delta: "Checking. " });
    chat.push("block", { block: { type: "web-sources", props: { sources: [{ url: "https://a.com" }] } } });
    chat.push("token", { delta: "Sixty minutes." });
    chat.close();
    await act(async () => void (await running()));
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: "Checking. Sixty minutes." } }]);
  });
});
