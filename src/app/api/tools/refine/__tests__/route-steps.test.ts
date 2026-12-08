/**
 * POST /api/tools/refine reports its one stage as its step (spec 2026-12-07 §3.3), in a one-card
 * rewrite's words (decision 20): "Rewriting the hook", never "Writing hooks". Live only: a refine is a
 * tap on a card and holds no question row, so nothing is kept on a question, and the new card's row
 * stores no steps either (final review B5: else the chat's latest turn would draw "Rewrote the hook ·
 * 1 step"). A refine that makes no card ends with its step crossed, as a run with no result does.
 *
 * The route, the recorder, the deriver and the message helpers are real; the database is the in-memory
 * store. The hooks and ideas runners are stubbed (the route, not the runner, reports the stage), and the
 * closing note's model call fails (non-fatal), so only the card is stored.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/tools/runners/hooks-runner", () => ({ runHooksPipeline: vi.fn() }));
vi.mock("@/lib/tools/runners/ideas-runner", () => ({ runIdeasPipeline: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));
vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(() => {
    throw new Error("no model in tests");
  }),
  QWEN_REASONING_MODEL: "qwen-test",
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runHooksPipeline } from "@/lib/tools/runners/hooks-runner";
import { runIdeasPipeline } from "@/lib/tools/runners/ideas-runner";
import { loadMessages } from "@/lib/threads/messages";

const THREAD = "thread-refine";
let db: FakeMessagesDb;

const hookCard = {
  type: "hook-card" as const,
  props: {
    hookLine: "Stop: the truth about protein shakes",
    audienceArchetype: "Skeptic",
    mechanism: "pattern interrupt",
    seedHook: "Stop: the truth about protein shakes",
    rank: 1,
    band: "Strong" as const,
    fraction: "8/10 stop",
    scrollQuote: "Wait, really?",
    model: "sim1-flash" as const,
    channel: "spoken",
  },
};
const ideaCard = {
  type: "idea-card" as const,
  props: {
    title: "Meal prep in 10 minutes",
    angle: "Speed",
    whyItFits: "Busy students",
    mechanism: "Proof",
    seedHook: "You have 10 minutes",
    needsTake: false,
    topic: "Meal prep",
    take: "Fast",
    format: null,
    band: "Mixed" as const,
    fraction: "6/10 stop",
    scrollQuote: "I have 10 minutes",
    model: "sim1-flash" as const,
  },
};

async function refine(skill: "hooks" | "idea"): Promise<string> {
  const { POST } = await import("@/app/api/tools/refine/route");
  const res = await POST(
    new Request("http://localhost/api/tools/refine", {
      method: "POST",
      body: JSON.stringify({ skill, instruction: "make it punchier", anchor: "```refine-anchor\nhookLine: Original\n---\ninstruction: make it punchier\n```", cardRef: 1 }),
      headers: { "Content-Type": "application/json" },
    }),
  );
  expect(res.status).toBe(200);
  return res.text();
}
const frames = (raw: string, name: string) =>
  raw
    .split("\n\n")
    .filter((f) => f.startsWith(`event: ${name}\n`))
    .map((f) => JSON.parse(f.split("\ndata: ")[1]!) as Record<string, unknown>);
const steps = (raw: string) => frames(raw, "run-step").map((s) => [s.id, s.status, s.words]);

beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  const noRow = () => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn((table: string) => (table === "messages" ? db.client.from(table) : noRow())),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD, user_id: "user-1", active_audience_id: null });
});

describe("POST /api/tools/refine — its one step, live only", () => {
  it("a hook: 'Rewriting the hook', then 'Rewrote the hook', live only: the new card's row stores no steps, and no question row is written", async () => {
    (runHooksPipeline as Mock).mockResolvedValue({ blocks: [hookCard], warnings: [] });

    const raw = await refine("hooks");

    expect(steps(raw)).toEqual([
      ["write", "active", "Rewriting the hook"],
      ["write", "done", "Rewrote the hook"],
    ]);
    // The old look's frames are unchanged.
    expect(frames(raw, "stage")).toEqual([
      { name: "Generating", status: "active" },
      { name: "Generating", status: "done" },
    ]);
    expect(frames(raw, "done")).toEqual([{ count: 1 }]);
    const rows = await loadMessages(THREAD);
    expect(rows.map((r) => r.role)).toEqual(["assistant"]);
    expect(rows[0]).not.toHaveProperty("steps");
    expect(db.userRows(THREAD)).toEqual([]);
  });

  it("an idea: 'Rewriting the idea'", async () => {
    (runIdeasPipeline as Mock).mockResolvedValue({ blocks: [ideaCard], warnings: [] });
    const raw = await refine("idea");
    expect(steps(raw)).toEqual([
      ["write", "active", "Rewriting the idea"],
      ["write", "done", "Rewrote the idea"],
    ]);
  });

  it("no card: the step is crossed in its working words; the frames the old look reads are as before", async () => {
    (runHooksPipeline as Mock).mockResolvedValue({ blocks: [], warnings: [] });

    const raw = await refine("hooks");

    expect(steps(raw)).toEqual([
      ["write", "active", "Rewriting the hook"],
      ["write", "done", "Rewrote the hook"],
      ["write", "failed", "Rewriting the hook"],
    ]);
    expect(frames(raw, "error")).toEqual([]);
    expect(frames(raw, "done")).toEqual([{ count: 0 }]);
    expect(await loadMessages(THREAD)).toEqual([]);
  });

  it("the runner throws: the error frame as before, and the working step is crossed", async () => {
    (runHooksPipeline as Mock).mockRejectedValue(new Error("writer down"));
    const raw = await refine("hooks");
    expect(frames(raw, "error")).toEqual([{ message: "writer down" }]);
    expect(steps(raw)).toEqual([
      ["write", "active", "Rewriting the hook"],
      ["write", "failed", "Rewriting the hook"],
    ]);
  });
});
