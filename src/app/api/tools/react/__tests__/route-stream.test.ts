/**
 * /api/tools/react streams its run when asked (spec 2026-12-07 §5): with `Accept: text/event-stream`
 * its three phases arrive as steps, and its last frame carries the same body the JSON answer does, so a
 * text simulation seals the same way either way. Without the header nothing changes. Flash and the
 * content characterizer are the I/O edges (mocked); the aggregate, the route and the recorder are real.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({ runFlashTextMode: vi.fn() }));
vi.mock("@/lib/tools/runners/predicted-pin", () => ({ pinPredictedSignature: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/audience/characterize-content", () => ({ characterizeContent: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({ insertMessage: vi.fn().mockResolvedValue(undefined) }));
// The error reporter is an I/O edge: its real client would send to Sentry.
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn() }));

import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runFlashTextMode } from "@/lib/engine/flash/run-flash-text-mode";
import { characterizeContent } from "@/lib/audience/characterize-content";
import { POST } from "@/app/api/tools/react/route";

const personas = (stops: number) =>
  Array.from({ length: 10 }, (_, i) => ({ archetype: `arch_${i}`, verdict: i < stops ? "stop" : "scroll", quote: `Quote ${i}` }));
const request = (accept?: string, body: unknown = { text: "what if I open with a question?", framing: "hook" }) =>
  new Request("http://localhost/api/tools/react", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...(accept ? { Accept: accept } : {}) },
  });
function framesOf(raw: string): Array<{ event: string; data: Record<string, unknown> }> {
  return raw
    .split("\n\n")
    .filter(Boolean)
    .map((f) => {
      const lines = f.split("\n");
      return {
        event: lines.find((l) => l.startsWith("event: "))!.slice(7),
        data: JSON.parse(lines.find((l) => l.startsWith("data: "))!.slice(6)) as Record<string, unknown>,
      };
    });
}

beforeEach(() => {
  vi.clearAllMocks();
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { niche_primary: "fitness" }, error: null }),
    // The credit meter's count (quota.ts `credits_used_since`): nothing spent yet.
    rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", active_audience_id: null });
  (runFlashTextMode as Mock).mockResolvedValue({ result: { personas: personas(6) }, warnings: [] });
  (characterizeContent as Mock).mockResolvedValue(null);
});

describe("POST /api/tools/react — the stream", () => {
  it("asked for a stream: its three phases as steps, then a done frame whose body is the JSON answer's", async () => {
    const json = await (await POST(request())).json();
    const res = await POST(request("text/event-stream"));
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    const frames = framesOf(await res.text());
    expect(frames.filter((f) => f.event === "run-step").map((f) => [f.data.id, f.data.status, f.data.words])).toEqual([
      ["build", "active", "Building your audience"],
      ["build", "done", "Built your audience"],
      ["watch", "active", "Your viewers are watching"],
      ["watch", "done", "Your viewers watched it"],
      ["count", "active", "Counting who stops"],
      ["count", "done", "Counted who stops"],
    ]);
    const last = frames[frames.length - 1]!;
    expect(last.event).toBe("done");
    expect(last.data).toEqual(json);
    expect(last.data.fraction).toBe("6/10 stop");
  });

  it("the reaction failing mid-stream: the working step's cross, and an error frame, never a done", async () => {
    (runFlashTextMode as Mock).mockRejectedValue(new Error("flash down"));
    const frames = framesOf(await (await POST(request("text/event-stream"))).text());
    expect(frames.find((f) => f.event === "error")!.data).toEqual({ error: "reaction_failed", status: 502 });
    expect(frames.filter((f) => f.event === "run-step").at(-1)!.data).toMatchObject({ id: "watch", status: "failed" });
    expect(frames.some((f) => f.event === "done")).toBe(false);
  });

  it("not asked: the JSON answer exactly as before", async () => {
    const res = await POST(request("application/json"));
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(await res.json()).toMatchObject({ fraction: "6/10 stop", population: null, slice: null });
  });

  it("the failed run's steps stop where the code stopped: no count step it never reached", async () => {
    (runFlashTextMode as Mock).mockRejectedValue(new Error("flash down"));
    const frames = framesOf(await (await POST(request("text/event-stream"))).text());
    expect(frames.filter((f) => f.event === "run-step").map((f) => [f.data.id, f.data.status])).toEqual([
      ["build", "active"],
      ["build", "done"],
      ["watch", "active"],
      ["watch", "failed"],
    ]);
  });

  it("an unexpected throw mid-stream is logged with its stack, reported to Sentry, crosses the working step, and sends a 500 error frame", async () => {
    const thrown = new Error("thread lookup down");
    (createOpenThreadLazy as Mock).mockRejectedValue(thrown);
    (Sentry.captureException as Mock).mockClear();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const frames = framesOf(await (await POST(request("text/event-stream"))).text());
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(Sentry.captureException).toHaveBeenCalledWith(thrown, { tags: { route: "api.tools.react" } });
      const line = logged.mock.calls.map((c) => String(c[0])).find((l) => l.includes("react stream failed"));
      expect(line).toBeDefined();
      expect(line).toContain("thread lookup down");
      expect(line).toContain("route-stream.test.ts");
      expect(frames.filter((f) => f.event === "run-step").map((f) => [f.data.id, f.data.status])).toEqual([
        ["build", "active"],
        ["build", "failed"],
      ]);
      expect(frames.filter((f) => f.event === "error").map((f) => f.data)).toEqual([{ error: "reaction_failed", status: 500 }]);
      expect(frames.some((f) => f.event === "done")).toBe(false);
    } finally {
      logged.mockRestore();
    }
  });

  it("not asked: the same bytes as before, and the 502 the same", async () => {
    const text = await (await POST(request())).text();
    expect(text).toBe(
      JSON.stringify({ fraction: "6/10 stop", scrollQuote: "Quote 0", personas: personas(6), population: null, slice: null }),
    );
    (runFlashTextMode as Mock).mockRejectedValue(new Error("flash down"));
    const failed = await POST(request());
    expect(failed.status).toBe(502);
    expect(failed.headers.get("Content-Type")).toContain("application/json");
    expect(await failed.text()).toBe(JSON.stringify({ error: "reaction_failed" }));
  });

  it("a refusal before the run is still a plain JSON status, asked for a stream or not", async () => {
    const res = await POST(request("text/event-stream", { text: "" }));
    expect(res.status).toBe(400);
  });
});
