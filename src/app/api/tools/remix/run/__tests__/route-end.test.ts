/**
 * POST /api/tools/remix/run marks the question the client stored as over (`ended: "done"`, live sample D1
 * 2026-12-08) only once its cards row is stored: a reopened wait stops at `done`. A cards row that failed
 * to store (the route ships the cards live anyway) claims no end, and the reopened wait falls back to its
 * window; a failed run stays `failed`. The routes, the recorder, the deriver and the message helpers are
 * real; the database is the in-memory store (its assistant inserts landing late: end-order.ts). The remix
 * runner is stubbed at its stage boundaries, as route-steps.test.ts beside it explains.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { RemixCardBlock } from "@/lib/tools/blocks";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { watchRunEnd } from "@/lib/run-steps/__tests__/end-order";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), setThreadTitleIfEmpty: vi.fn().mockResolvedValue(false) }));
vi.mock("@/lib/tools/runners/remix-runner", () => ({ runRemixPipeline: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runRemixPipeline } from "@/lib/tools/runners/remix-runner";
import { loadMessages } from "@/lib/threads/messages";

const THREAD = "thread-remix-end";
const LINK = "https://www.tiktok.com/@maker/video/7300000000000000001";
let db: FakeMessagesDb;
let watch: ReturnType<typeof watchRunEnd>;

const card = (): RemixCardBlock => ({
  type: "remix-card",
  props: {
    adaptedHook: "The real reason beginners quit",
    angle: "Cold open",
    whoItsFor: "Beginner creators",
    formatBorrowed: "open-loop cold open",
    sourceDecode: { hookPattern: "A question", structure: "Open, three points, payoff", theTurn: "The pivot", emotionalBeat: "Competence" },
    band: "Strong",
    fraction: "7/10 stop",
    scrollQuote: "This made me stop.",
    model: "sim1-flash",
  },
});

type Stage = (name: string, status: "active" | "done") => void;
function runner(outcome: "cards" | "resolve_failed" | "no_cards", during?: () => void) {
  return async ({ onStage }: { onStage?: Stage }) => {
    onStage?.("Resolving", "active");
    if (outcome === "resolve_failed") return { blocks: [], warnings: ["Resolve failed: gone"], blueprint: null, error: "resolve_failed" };
    onStage?.("Resolving", "done");
    onStage?.("Decoding", "active");
    onStage?.("Decoding", "done");
    onStage?.("Adapting", "active");
    onStage?.("Adapting", "done");
    during?.();
    return { blocks: outcome === "cards" ? [card()] : [], warnings: [], blueprint: null };
  };
}

const json = { "Content-Type": "application/json" };
async function remix(): Promise<string> {
  const { POST } = await import("@/app/api/tools/remix/run/route");
  const res = await POST(new Request("http://localhost/api/tools/remix/run", { method: "POST", body: JSON.stringify({ url: LINK }), headers: json }));
  expect(res.status).toBe(200);
  return res.text();
}
async function userTurn(body: unknown): Promise<void> {
  const { POST } = await import("@/app/api/threads/user-turn/route");
  const res = await POST(new Request("http://localhost/api/threads/user-turn", { method: "POST", body: JSON.stringify(body), headers: json }));
  expect(res.status).toBe(200);
}
const answers = () => db.tables.messages!.filter((r) => r.role === "assistant").map((r) => String(r.id));

beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  watch = watchRunEnd(db.client, () => db.tables);
  (createServiceClient as Mock).mockReturnValue(watch.client);
  const noRow = () => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn((table: string) => (table === "messages" ? db.client.from(table) : noRow())),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD, user_id: "user-1", active_audience_id: null });
});

describe("POST /api/tools/remix/run — the question's run ends `done` after its cards row", () => {
  it("the cards row lands, then `done`", async () => {
    (runRemixPipeline as Mock).mockImplementation(runner("cards"));
    await userTurn({ text: LINK, skill: "remix" });
    await remix();
    expect(answers()).toHaveLength(1);
    expect(watch.firstDone()).toEqual({ ended: "done", answers: answers() });
    const [question] = await loadMessages(THREAD);
    expect(question!.run).toMatchObject({ skill: "remix", ended: "done" });
  });

  it("the cards row fails to store: no `done` claimed (the cards went out live; the reopened wait falls back to its window)", async () => {
    (runRemixPipeline as Mock).mockImplementation(runner("cards", () => db.failOn("messages", "insert")));
    await userTurn({ text: LINK, skill: "remix" });
    const raw = await remix();
    expect(raw).toContain("event: content\n");
    expect(answers()).toEqual([]);
    expect(watch.firstDone()).toBeUndefined();
    const [question] = await loadMessages(THREAD);
    expect(question!.run!.ended).toBeUndefined();
  });

  it.each(["resolve_failed", "no_cards"] as const)("%s: the run stays `failed`, never `done`", async (outcome) => {
    (runRemixPipeline as Mock).mockImplementation(runner(outcome));
    await userTurn({ text: LINK, skill: "remix" });
    await remix();
    expect(watch.firstDone()).toBeUndefined();
    const [question] = await loadMessages(THREAD);
    expect(question!.run!.ended).toBe("failed");
  });
});
