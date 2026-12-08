/**
 * route.test.ts — Ideas API route integration tests (Plan 03-03, Task 2).
 *
 * Tests:
 *   - POST /api/tools/ideas: 401 unauth, 400 over-cap ask, SSE stream with
 *     content-first events (card faces + lead scrollQuote), KC_GEN_VERSION stamp
 *   - POST /api/tools/ideas/develop: 401, 400 over-cap anchor, in-thread Hooks placeholder
 *
 * Runner unit tests live in: src/lib/tools/runners/__tests__/ideas-runner.test.ts
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { IdeaCardBlock } from "@/lib/tools/blocks";

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(),
}));

// The message store is stubbed in this file. A user turn reaches `insertMessage` as it did before
// `insertUserTurnUnlessRepeat` (its repeat rule is tested against a real store in
// src/lib/threads/__tests__/insert-user-turn.test.ts and the chat and ideas route-repeat-ask tests).
vi.mock("@/lib/threads/messages", () => {
  const insertMessage = vi.fn();
  return {
    insertMessage,
    insertUserTurnUnlessRepeat: (threadId: string, block: unknown, kcGenVersion?: string) =>
      insertMessage(threadId, "user", [block], kcGenVersion),
  };
});

// The real `setThreadTitleIfEmpty` runs (its write goes to the stubbed service client below);
// only the thread lookup is stubbed.
vi.mock("@/lib/threads/threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/threads/threads")>()),
  createOpenThreadLazy: vi.fn(),
  getOpenThread: vi.fn(),
}));

vi.mock("@/lib/tools/runners/ideas-runner", () => ({
  runIdeasPipeline: vi.fn(),
}));

// /develop route now calls runHooksPipeline (D-07 real generation)
vi.mock("@/lib/tools/runners/hooks-runner", () => ({
  runHooksPipeline: vi.fn().mockResolvedValue({
    blocks: [
      {
        type: "hook-card",
        props: {
          hookLine: "Test hook line",
          audienceArchetype: "Stops the skeptic",
          mechanism: "Test mechanism prose",
          seedHook: "Test seed",
          rank: 1,
          band: "Strong",
          fraction: "7/10 stop",
          scrollQuote: "This stopped me",
          model: "sim1-flash",
          channel: null,
        },
      },
    ],
    warnings: [],
    seedHookPath: "structured",
  }),
}));

vi.mock("@/lib/kc/assembler", () => ({
  assembleBundle: vi.fn(() => "mocked bundle"),
}));

vi.mock("@/lib/kc/kc-stamp", () => ({
  withKcStamp: vi.fn((obj: Record<string, unknown>) => ({
    ...obj,
    kcGenVersion: "gen.1.0.0",
  })),
  KC_PROVENANCE_FIELD: "kcGenVersion",
  kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })),
}));

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function makeIdeaCard(i: number): IdeaCardBlock {
  return {
    type: "idea-card",
    props: {
      title: `Idea ${i}`,
      angle: `Angle ${i}`,
      whyItFits: "Because: fitness",
      mechanism: `Mechanism ${i}`,
      seedHook: `Hook ${i}`,
      needsTake: false,
      topic: `Topic ${i}`,
      take: `Take ${i}`,
      format: null,
      band: "Mixed",
      fraction: "6/10 stop",
      scrollQuote: `This stopped me because ${i}`,
      model: "sim1-flash",
    },
  };
}

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/tools/ideas", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

// ─── POST /api/tools/ideas ────────────────────────────────────────────────────

describe("POST /api/tools/ideas (route)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when user is not authenticated", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    });

    const { POST } = await import("@/app/api/tools/ideas/route");
    const res = await POST(makeRequest({ ask: "ideas" }));
    expect(res.status).toBe(401);
  });

  it("returns 400 when ask exceeds MAX_MESSAGE_LENGTH (server-side cap, WARNING-5)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user-123" } },
        }),
      },
    });

    const { POST } = await import("@/app/api/tools/ideas/route");
    const res = await POST(makeRequest({ ask: "x".repeat(2001) }));
    expect(res.status).toBe(400);
  });

  it("generates 3 idea-card blocks, persists stamped message, streams content-first", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createServiceClient } = await import("@/lib/supabase/service");
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { insertMessage } = await import("@/lib/threads/messages");

    const mockUser = { id: "user-123" };
    const mockThread = { id: "thread-abc", user_id: "user-123" };
    const mockBlocks = [makeIdeaCard(1), makeIdeaCard(2), makeIdeaCard(3)];

    const mockSvcClient = {
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: mockUser } }) },
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
    (createServiceClient as ReturnType<typeof vi.fn>).mockReturnValue(mockSvcClient);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue(mockThread);
    (runIdeasPipeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      blocks: mockBlocks,
      warnings: [],
      seedHookPath: "structured",
    });
    (insertMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "msg-xyz" });

    const { POST } = await import("@/app/api/tools/ideas/route");
    const res = await POST(makeRequest({ ask: "fitness ideas", platform: "tiktok" }));

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let rawOutput = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      rawOutput += decoder.decode(value, { stream: true });
    }

    expect(rawOutput).toContain("event: status");
    expect(rawOutput).toContain("event: content");
    expect(rawOutput).toContain("event: score");

    // Stage A (N-8): the USER-ACTION row persists first — a pill run is a real turn now,
    // so a reload can never fold it into the previous turn.
    expect(insertMessage).toHaveBeenCalledTimes(2);
    const [, userRole] = (insertMessage as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(userRole).toBe("user");
    // KC_GEN_VERSION stamp persisted via insertMessage: blocks array is the 3rd arg
    // (canonical body), kcGenVersion the 4th arg (insertMessage stores the wrapper).
    const [threadId, role, blocks, kcGenVersion] = (insertMessage as ReturnType<typeof vi.fn>).mock.calls[1]!;
    expect(threadId).toBe("thread-abc");
    expect(role).toBe("assistant");
    expect(Array.isArray(blocks)).toBe(true);
    // The turn's RUN STAMP leads the message, then the cards. <ThreadTurn> reads it to rebuild the
    // intro + stage receipt a reload would otherwise lose (lib/tools/run-header.ts).
    expect((blocks as { type: string }[])[0]!.type).toBe("run-header");
    expect((blocks as { props: { skill: string } }[])[0]!.props.skill).toBe("ideas");
    expect(blocks as unknown[]).toHaveLength(4);
    expect(typeof kcGenVersion).toBe("string");
    expect(kcGenVersion as string).toMatch(/^gen\./);
  });

  it("content event carries lead scrollQuote on the card face (D-04/WARNING-4)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createServiceClient } = await import("@/lib/supabase/service");
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { insertMessage } = await import("@/lib/threads/messages");

    const mockBlocks = [makeIdeaCard(1)];
    const mockThread = { id: "thread-def" };

    const mockSvcClient = {
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u-1" } } }) },
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
    (createServiceClient as ReturnType<typeof vi.fn>).mockReturnValue(mockSvcClient);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue(mockThread);
    (runIdeasPipeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      blocks: mockBlocks,
      warnings: [],
      seedHookPath: "structured",
    });
    (insertMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "msg-1" });

    const { POST } = await import("@/app/api/tools/ideas/route");
    const res = await POST(makeRequest({ ask: "ideas", platform: "tiktok" }));

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let rawOutput = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      rawOutput += decoder.decode(value, { stream: true });
    }

    expect(rawOutput).toContain("scrollQuote");
    expect(rawOutput).toContain("This stopped me because 1");
  });

  // A chat started from Ideas used to stay untitled: the route never titled its thread. Like the
  // hooks route: the typed ask, else the top idea's title, written once after the cards persist.
  describe("titles the thread", () => {
    async function runIdeas(body: unknown, blocks: IdeaCardBlock[]) {
      const { createClient } = await import("@/lib/supabase/server");
      const { createServiceClient } = await import("@/lib/supabase/service");
      const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
      const { createOpenThreadLazy } = await import("@/lib/threads/threads");
      const { insertMessage } = await import("@/lib/threads/messages");

      // The database, stubbed: it records the title write and its guards.
      const svc = {
        from: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: { id: "thread-t" }, error: null }),
      };
      (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u-t" } } }) },
        from: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      });
      (createServiceClient as ReturnType<typeof vi.fn>).mockReturnValue(svc);
      (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "thread-t" });
      (runIdeasPipeline as ReturnType<typeof vi.fn>).mockResolvedValue({ blocks, warnings: [], seedHookPath: "structured" });
      (insertMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "msg-t" });

      const { POST } = await import("@/app/api/tools/ideas/route");
      const res = await POST(makeRequest(body));
      await res.text();
      return svc;
    }

    it("from the typed ask", async () => {
      const svc = await runIdeas({ ask: "  meal prep for busy students  " }, [makeIdeaCard(1), makeIdeaCard(2)]);
      expect(svc.update).toHaveBeenCalledTimes(1);
      expect(svc.update).toHaveBeenCalledWith({ title: "meal prep for busy students" });
      expect(svc.from).toHaveBeenCalledWith("threads");
      expect(svc.eq).toHaveBeenCalledWith("id", "thread-t");
      expect(svc.eq).toHaveBeenCalledWith("user_id", "u-t");
      // Write-once: only an untitled thread takes it.
      expect(svc.is).toHaveBeenCalledWith("title", null);
    });

    it("from the top idea's title when nothing was typed", async () => {
      const svc = await runIdeas({}, [makeIdeaCard(1), makeIdeaCard(2)]);
      expect(svc.update).toHaveBeenCalledTimes(1);
      expect(svc.update).toHaveBeenCalledWith({ title: "Idea 1" });
    });

    it("not at all when the run made no ideas", async () => {
      const svc = await runIdeas({ ask: "meal prep" }, []);
      expect(svc.update).not.toHaveBeenCalled();
    });
  });
});

// ─── POST /api/tools/ideas/develop ───────────────────────────────────────────

describe("POST /api/tools/ideas/develop (chain-anchor route)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    });

    const req = new Request("http://localhost/api/tools/ideas/develop", {
      method: "POST",
      body: JSON.stringify({ anchor: "Fitness idea text", platform: "tiktok" }),
      headers: { "Content-Type": "application/json" },
    });

    const { POST: DEVELOP } = await import("@/app/api/tools/ideas/develop/route");
    const res = await DEVELOP(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when anchor exceeds server-side cap (WARNING-5)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u-1" } } }),
      },
    });

    const req = new Request("http://localhost/api/tools/ideas/develop", {
      method: "POST",
      body: JSON.stringify({ anchor: "x".repeat(5001), platform: "tiktok" }),
      headers: { "Content-Type": "application/json" },
    });

    const { POST: DEVELOP } = await import("@/app/api/tools/ideas/develop/route");
    const res = await DEVELOP(req);
    expect(res.status).toBe(400);
  });

  it("appends Hooks placeholder to open thread and returns threadId + messageId", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createServiceClient } = await import("@/lib/supabase/service");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { insertMessage } = await import("@/lib/threads/messages");

    const mockThread = { id: "thread-hooks" };
    const mockMsg = { id: "msg-hooks" };

    const mockSvcClient = {
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };

    // The /develop route now loads creator_profiles (real Hooks generation, D-07).
    // Provide a createClient mock with .from() chain so the profile load succeeds.
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u-1" } } }) },
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });
    (createServiceClient as ReturnType<typeof vi.fn>).mockReturnValue(mockSvcClient);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue(mockThread);
    (insertMessage as ReturnType<typeof vi.fn>).mockResolvedValue(mockMsg);

    const req = new Request("http://localhost/api/tools/ideas/develop", {
      method: "POST",
      body: JSON.stringify({
        anchor: "5 fitness myths busted",
        platform: "tiktok",
        ideaId: "idea-123",
      }),
      headers: { "Content-Type": "application/json" },
    });

    const { POST: DEVELOP } = await import("@/app/api/tools/ideas/develop/route");
    const res = await DEVELOP(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.threadId).toBe("thread-hooks");
    expect(json.messageId).toBe("msg-hooks");

    // Stage A (N-8): user-action row first, then the assistant hook-cards.
    expect(insertMessage).toHaveBeenCalledTimes(2);
    const [, userRole] = (insertMessage as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(userRole).toBe("user");
    const [threadId, role, blocks] = (insertMessage as ReturnType<typeof vi.fn>).mock.calls[1]!;
    expect(threadId).toBe("thread-hooks");
    expect(role).toBe("assistant");
    expect(Array.isArray(blocks)).toBe(true);
    const blockText = JSON.stringify(blocks);
    expect(blockText.toLowerCase()).toContain("hook");
  });
});

// ─── One proven video per run (owner 2026-12-07) ─────────────────────────────

describe("POST /api/tools/ideas — the run streams its source", () => {
  beforeEach(() => vi.clearAllMocks());

  it("forwards the runner's source as a `source` frame", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createServiceClient } = await import("@/lib/supabase/service");
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { insertMessage } = await import("@/lib/threads/messages");

    const proof = { handle: "study.with.nia", videoUrl: null, coverUrl: null, hookTemplate: null, archetype: null, multiplier: 14, views: null, baselineLabel: "vs followers", fitLabel: "adjacent", teardownId: "td-9" };
    const db = {
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u-src" } } }) },
      ...db,
    });
    (createServiceClient as ReturnType<typeof vi.fn>).mockReturnValue(db);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "thread-src" });
    (insertMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "msg-src" });
    (runIdeasPipeline as ReturnType<typeof vi.fn>).mockImplementation(async (input: { onSource?: (p: unknown) => void }) => {
      input.onSource?.(proof);
      return { blocks: [makeIdeaCard(1)], warnings: [], seedHookPath: "structured" };
    });

    const { POST } = await import("@/app/api/tools/ideas/route");
    const raw = await (await POST(makeRequest({ ask: "ideas", platform: "tiktok" }))).text();

    const frame = raw.split("\n\n").find((f) => f.startsWith("event: source\n"));
    expect(frame).toBeDefined();
    expect(JSON.parse(frame!.slice(frame!.indexOf("data: ") + 6))).toEqual(proof);
  });
});
