/**
 * route.tiktok-only.test.ts — Remix refuses a link it cannot read BEFORE spending anything.
 *
 * The route accepted any string. The fetch underneath (`resolveAndRehost` → the TikTok scraper)
 * reads TikTok only, whatever platform the link is from, so a public Instagram or YouTube link
 * spent a rationed Apify run to come back with nothing — and the creator was told to "check it's
 * a public video URL", which it was.
 *
 * The runner is the REAL one here (route.test.ts mocks it). Only the paid boundary is replaced:
 * the resolver. So "the resolver was never called" means the route stopped the run itself, not
 * that a mocked runner never reached it.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── I/O boundaries ─────────────────────────────────────────────────────────────

// The Apify fetch + re-host. Rejects, so a run that DOES reach it ends at once (resolve_failed)
// instead of walking on into the model calls.
const mockResolveAndRehost = vi.fn();
vi.mock("@/lib/engine/remix/resolve-and-rehost", () => ({
  resolveAndRehost: (...args: unknown[]) => mockResolveAndRehost(...args),
}));

// The database: session client, thread + message writes, the credit ledger.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({ insertMessage: vi.fn() }));
const { mockLedgerInsert } = vi.hoisted(() => ({
  mockLedgerInsert: vi.fn(async (_row: Record<string, unknown>) => ({ error: null })),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({ from: () => ({ insert: mockLedgerInsert }) })),
}));

import { REMIX_UNSUPPORTED_LINK } from "@/lib/tools/skill-capabilities";

// ─── Helpers ────────────────────────────────────────────────────────────────────

function post(body: unknown) {
  return new Request("http://localhost/api/tools/remix/run", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

async function drain(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

beforeEach(async () => {
  vi.clearAllMocks();
  mockResolveAndRehost.mockRejectedValue(new Error("scrape returned nothing"));

  const { createClient } = await import("@/lib/supabase/server");
  const { createOpenThreadLazy } = await import("@/lib/threads/threads");
  (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  });
  (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
    id: "thread-1",
    user_id: "user-1",
  });
});

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe("POST /api/tools/remix/run — TikTok links only", () => {
  it.each([
    ["an Instagram reel", "https://www.instagram.com/reel/C8abcdEFGhi/"],
    ["a YouTube short", "https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    ["a link that only mentions TikTok", "https://example.com/?next=https://www.tiktok.com/@a/video/1"],
    ["text that is not a link", "that viral gym video everyone is copying"],
  ])("%s gets a 400 with the plain reason, and nothing is fetched, saved or billed", async (_what, url) => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url }));

    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).not.toContain("text/event-stream");
    expect(await res.json()).toEqual({
      error: REMIX_UNSUPPORTED_LINK.error,
      message: "Remix works with TikTok links for now. Paste a TikTok video link.",
    });

    // Nothing was spent: the resolver (the Apify run) never started.
    expect(mockResolveAndRehost).not.toHaveBeenCalled();
    // And nothing was written: no thread opened, no message saved, no credit taken.
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { insertMessage } = await import("@/lib/threads/messages");
    expect(createOpenThreadLazy).not.toHaveBeenCalled();
    expect(insertMessage).not.toHaveBeenCalled();
    expect(mockLedgerInsert).not.toHaveBeenCalled();
  });

  it("THE CONTROL: a TikTok link still reaches the resolver (the mock is live)", async () => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url: "https://www.tiktok.com/@creator/video/7301234567890123456" }));

    expect(res.status).toBe(200);
    const body = await drain(res);

    expect(mockResolveAndRehost).toHaveBeenCalledTimes(1);
    expect(mockResolveAndRehost.mock.calls[0]![0]).toBe(
      "https://www.tiktok.com/@creator/video/7301234567890123456",
    );
    expect(body).toContain("resolve_failed"); // the mocked fetch failed; nothing was billed
    expect(mockLedgerInsert).not.toHaveBeenCalled();
  });

  it.each(["https://vt.tiktok.com/ZSabc123/", "https://m.tiktok.com/v/7301234567890123456.html"])(
    "the app's own short link %s is a TikTok link and reaches the resolver",
    async (url) => {
      const { POST } = await import("@/app/api/tools/remix/run/route");
      const res = await POST(post({ url }));

      expect(res.status).toBe(200);
      await drain(res);
      expect(mockResolveAndRehost).toHaveBeenCalledTimes(1);
      expect(mockResolveAndRehost.mock.calls[0]![0]).toBe(url);
    },
  );

  it("a look-alike host is not a TikTok link", async () => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url: "https://tiktok.com.example.org/@creator/video/1" }));

    expect(res.status).toBe(400);
    expect(mockResolveAndRehost).not.toHaveBeenCalled();
  });

  it("a TikTok link with stray spaces around it is still accepted", async () => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url: "  https://vm.tiktok.com/ZMabc123/  " }));

    expect(res.status).toBe(200);
    await drain(res);
    expect(mockResolveAndRehost).toHaveBeenCalledTimes(1);
    // The link that was checked is the link that is fetched.
    expect(mockResolveAndRehost.mock.calls[0]![0]).toBe("https://vm.tiktok.com/ZMabc123/");
  });
});
