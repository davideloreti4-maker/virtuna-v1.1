/** @vitest-environment happy-dom */
/**
 * The ask-back panel (Part 2) in the real composer, under the new look: a thread whose last turn holds a panel
 * opens with it open after the words, no next-step chips under it; Submit sends the visible text as the chat ask
 * with the picks as `answer`, draws the sent bubble, and the panel reads as answered.
 *
 * The real composer and its real stream hooks. Stand-ins only for the network (`fetch`), the router and the
 * storage client (the harness of composer-regenerate.flag-on.test.tsx). Fixture text is invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithClient } from "@/test/render-with-client";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/flags/ambient-v2", () => ({ AMBIENT_V2_ENABLED: true }));
vi.mock("@/lib/flags/concept-v8", () => ({ CONCEPT_V8_ENABLED: true }));

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => "/home",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) },
  }),
}));

import { Composer } from "../composer";
import { forgetResumesSent } from "@/lib/thread-next/resumes-sent";

// ── the network ──────────────────────────────────────────────────────────────
type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
/** Stop's call to the server (`/api/tools/chat/stop`), kept apart so a path's count is its runs. */
let stops: Call[] = [];
/** How a stream path answers, by path; a path with none set ends at once with no frames. */
let streams: Record<string, (signal: AbortSignal | null | undefined, n: number) => Response> = {};
let threadFixture: unknown;
let audiencesFixture: unknown = { audiences: [] };

const at = "2026-11-21T00:00:00.000Z";
const msg = (id: string, role: "user" | "assistant", text: string) => ({
  id,
  thread_id: "t1",
  role,
  blocks: [{ type: "markdown", props: { text } }],
  created_at: at,
});
/** One settled exchange: the open thread, so the field is docked under it. */
const historyThread = () => ({ threadId: "t1", messages: [msg("u1", "user", "first ask"), msg("m1", "assistant", "First answer.")], simSeals: {} });

/** An SSE body of these frames (after `delayMs`); held open until the request aborts, or closed after them. */
function sse(signal: AbortSignal | null | undefined, frames: Array<[string, unknown]>, hold: boolean, delayMs = 0): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      for (const [event, data] of frames) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      if (!hold) {
        controller.close();
        return;
      }
      signal?.addEventListener("abort", () => controller.error(new DOMException("The operation was aborted.", "AbortError")));
    },
  });
  return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
}
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

beforeEach(() => {
  cleanup();
  forgetResumesSent();
  calls = [];
  stops = [];
  streams = {};
  threadFixture = historyThread();
  audiencesFixture = { audiences: [] };
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/api/tools/chat/stop")) {
      stops.push({ url, init });
      return { ok: true, status: 204, json: async () => ({}) } as unknown as Response;
    }
    calls.push({ url, init });
    const entry = Object.entries(streams).find(([path]) => url.includes(path));
    if (entry) return entry[1](init?.signal, calls.filter((c) => c.url.includes(entry[0])).length);
    if (url.includes("/api/tools/")) return sse(init?.signal, [], false);
    if (url.includes("/api/threads/open")) return json(threadFixture);
    if (url.includes("/api/threads/new")) return json({ threadId: "t-new" });
    if (url.includes("/api/audiences")) return json(audiencesFixture);
    if (url.includes("/api/tracked-accounts")) return json({ accounts: [] });
    if (url.includes("/api/saved")) return json({ items: [] });
    if (url.includes("/api/surfaces/drops")) return json({ drops: [] });
    return json({});
  }) as typeof fetch;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:test/1");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const requests = (path: string) => calls.filter((c) => c.url.includes(path));
const bodyOf = (c: Call) => JSON.parse(String(c.init?.body ?? "{}")) as Record<string, unknown>;
const threadText = () => screen.getByTestId("composer-thread-region").textContent ?? "";

async function renderComposer() {
  renderWithClient(<Composer />);
  await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText("Opening thread…")).toBeNull());
  await screen.findByTestId("next-field-dock");
}


// ── a thread whose last turn asks ────────────────────────────────────────────
const ASK_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const PANEL = {
  type: "ask-user",
  props: {
    askId: ASK_ID,
    origin: "model",
    toolCallId: "call_1",
    questions: [
      {
        question: "Which platform will you post it on?",
        header: "Platform",
        options: [
          { label: "TikTok", description: "Fast cuts, sound on." },
          { label: "Instagram", description: "Reels." },
        ],
        multi: false,
      },
    ],
  },
};
const askingThread = () => ({
  threadId: "t1",
  messages: [
    msg("u1", "user", "What should my first video be?"),
    // Stored as the route stores it: the panel's row, then the words.
    { id: "m1", thread_id: "t1", role: "assistant", blocks: [PANEL], created_at: at },
    { id: "m2", thread_id: "t1", role: "assistant", blocks: [{ type: "markdown", props: { text: "One thing first.", origin: "chat-agent" } }], created_at: at },
  ],
  simSeals: {},
});
const panel = () => document.querySelector<HTMLElement>('[data-part="ask-panel"]');
/** The weekly meter's refusal, as the chat route answers it before anything is saved. */
const METER_WALL = {
  error: "credit_quota_exceeded",
  message: "You've used this week's usage. It resets on Monday.",
  tier: "starter",
  inTrial: false,
  reason: "allowance",
  percentUsed: 100,
  resetsAt: "2026-12-14T00:00:00.000Z",
};

describe("the composer and an ask-back panel", () => {
  it("opens with the panel open; Submit sends the label as the ask and the picks as `answer`", async () => {
    threadFixture = askingThread();
    await renderComposer();
    await waitFor(() => expect(panel()?.dataset.state).toBe("open"));
    expect(screen.queryByRole("button", { name: /^Follow up: / })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(requests("/api/tools/chat").length).toBe(1));
    const body = bodyOf(requests("/api/tools/chat")[0]!);
    expect(body).toMatchObject({ ask: "Instagram", answer: { askId: ASK_ID, picks: [{ q: 0, options: [1] }] } });
    expect(body).not.toHaveProperty("skill");
    // The sent question is drawn, and the panel is a record now.
    await waitFor(() => expect(panel()?.dataset.state).toBe("answered"));
    expect(panel()?.textContent).toBe("Platform: Instagram");
    expect(threadText()).toContain("Instagram");
  });

  it("a send the meter refuses: the sent question goes, the panel can be answered and sent again", async () => {
    threadFixture = askingThread();
    let refuse = true;
    streams["/api/tools/chat"] = (signal) =>
      refuse ? ({ ok: false, status: 402, json: async () => METER_WALL } as unknown as Response) : sse(signal, [], false);
    await renderComposer();
    await waitFor(() => expect(panel()?.dataset.state).toBe("open"));

    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(requests("/api/tools/chat").length).toBe(1));
    await waitFor(() => expect(panel()?.dataset.state).toBe("open"));
    expect(threadText()).not.toContain("Platform: Instagram");
    // The sent question is gone: the thread holds its one question again.
    expect(screen.getAllByRole("heading", { name: "You" })).toHaveLength(1);

    refuse = false;
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(requests("/api/tools/chat").length).toBe(2));
    expect(bodyOf(requests("/api/tools/chat")[1]!)).toMatchObject({ ask: "Instagram", answer: { askId: ASK_ID } });
  });
});
