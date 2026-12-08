// src/app/api/tools/hooks/__tests__/route-end.test.ts
/**
 * /api/tools/hooks marks its question's run over (`ended: "done"`, live sample D1 2026-12-08) only once
 * every answer row is stored: the cards row, then the closing line (the follow-up, a second row written
 * after the `done` frame). A reopened wait stops at `done`, so a `done` before the closing line would lose
 * it. A run that made nothing stays `failed`. The route, the runner, the grounding seam, the recorder and
 * the message helpers are real; Qwen, retrieval, the query distiller and the database (the in-memory
 * store, its assistant inserts landing late: end-order.ts) are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import type { RetrievedExample } from "@/lib/grounding/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { watchRunEnd } from "@/lib/run-steps/__tests__/end-order";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn(),
  getOpenThread: vi.fn(),
  setThreadTitleIfEmpty: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen-test",
  QWEN_FAST_MODEL: "qwen-test-fast",
}));
vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({ runFlashTextMode: vi.fn(), runFlashTextModeBatch: vi.fn() }));
vi.mock("@/lib/audience/characterize-content", () => ({ characterizeContent: vi.fn() }));
vi.mock("@/lib/tools/runners/predicted-pin", () => ({ pinPredictedSignature: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/kc/assembler", () => ({
  assembleBundle: vi.fn((input: { corpus?: string }) => `PROFILE\n\nGrounded examples:\n<<<USER_CONTENT>>>\n${input.corpus ?? ""}\n<<<END_USER_CONTENT>>>\n\nASK`),
}));
vi.mock("@/lib/grounding/distill-query", () => ({ distillSearchQuery: vi.fn(async (q: string) => q) }));
vi.mock("@/lib/grounding/retrieve", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/grounding/retrieve")>()),
  retrieveCachedExamples: vi.fn(),
}));
vi.mock("@/lib/kc/kc-stamp", () => ({
  kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })),
  withKcStamp: vi.fn((o: Record<string, unknown>) => ({ ...o, kcGenVersion: "gen.1.0.0" })),
  KC_PROVENANCE_FIELD: "kcGenVersion",
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";
import { POST } from "@/app/api/tools/hooks/route";

const THREAD = "thread-end";
const SOURCE: RetrievedExample = {
  teardownId: "td-1",
  handle: "nia.makes",
  videoUrl: "https://www.tiktok.com/@nia.makes/video/7300000000000000001",
  coverUrl: "https://cdn.example/cover.jpg",
  platform: "tiktok",
  multiplier: 14,
  views: 2_100_000,
  baselineLabel: "vs followers",
  fitLabel: "adjacent",
  hookArchetype: "confession",
  format: "talking-head",
  visualSetting: "studio_set",
  editingStyle: "office-room-yap",
  hookTechniques: [],
  niche: "education",
  similarity: 0.66,
  spokenHook: "I spent $40 on meal prep and regretted it.",
  hookTemplate: "I spent [amount] on [thing] and regretted it.",
  template: null,
  idea: null,
  whyItWorks: null,
  sourcePool: "scraped",
  trustWeight: 1,
  fromPersonal: false,
};
const hook = (i: number) => ({
  hookLine: `Hook line number ${i} about cheap student meals`,
  mechanism: "Confession first, then the fix.",
  seedHook: `Seed ${i}`,
  channel: "spoken",
  needsTake: false,
  personaStops: 8 - i,
  stopQuote: "Wait, how much?",
  sourceIndex: 1,
});
const CLOSING = "The confession opener is the one to film first.";

/** Qwen: the writing (one JSON answer), and the closing line (a stream) — or none of either. */
function qwen({ hooks = 3, closing = CLOSING as string | null } = {}) {
  const create = vi.fn(async (params: { stream?: boolean }) => {
    if (params.stream) {
      if (closing === null) throw new Error("closing line failed");
      return (async function* () {
        yield { choices: [{ delta: { content: closing } }] };
      })();
    }
    return { choices: [{ message: { content: JSON.stringify({ hooks: Array.from({ length: hooks }, (_, i) => hook(i + 1)) }) } }] };
  });
  (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create } } });
}

const framesOf = (raw: string, name: string) =>
  raw
    .split("\n\n")
    .filter((f) => f.startsWith(`event: ${name}\n`))
    .map((f) => JSON.parse(f.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as Record<string, unknown>);
const hooksRun = async () =>
  (
    await POST(
      new Request("http://localhost/api/tools/hooks", { method: "POST", body: JSON.stringify({ ask: "3 hooks for meal prep", platform: "tiktok", count: 3 }), headers: { "Content-Type": "application/json" } }),
    )
  ).text();

let db: FakeMessagesDb;
let watch: ReturnType<typeof watchRunEnd>;
const answers = () => db.tables.messages!.filter((r) => r.role === "assistant");
const questionRun = () => (db.tables.messages!.find((r) => r.role === "user")!.body as { run: { ended?: string; skill: string } }).run;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GROUNDING_HOOKS_ENABLED", "true");
  db = fakeMessagesDb();
  watch = watchRunEnd(db.client, () => db.tables);
  (createServiceClient as Mock).mockReturnValue(watch.client);
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD, user_id: "user-123", active_audience_id: null });
  (retrieveCachedExamples as Mock).mockResolvedValue({
    examples: [SOURCE],
    enough: true,
    stats: { matched: 1, good: 1, minRows: 1, minSimilarity: 0, rank: "structural", archetypes: 1 },
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tools/hooks — the question's run ends `done` after its last answer row", () => {
  it("the cards row, then the closing line, then `done`: never before either lands", async () => {
    qwen();
    const raw = await hooksRun();
    expect(framesOf(raw, "followup")).toEqual([{ text: CLOSING }]);

    const rows = answers();
    expect(rows).toHaveLength(2);
    expect(watch.firstDone()).toEqual({ ended: "done", answers: rows.map((r) => String(r.id)) });
    expect(questionRun()).toMatchObject({ skill: "hooks", ended: "done" });
  });

  it("the closing line fails: `done` after the cards row, its only answer", async () => {
    qwen({ closing: null });
    await hooksRun();
    const rows = answers();
    expect(rows).toHaveLength(1);
    expect(watch.firstDone()!.answers).toEqual([String(rows[0]!.id)]);
    expect(questionRun().ended).toBe("done");
  });

  it("the writer returns no hook: the run stays `failed`, never `done`", async () => {
    qwen({ hooks: 0 });
    await hooksRun();
    expect(answers()).toEqual([]);
    expect(watch.firstDone()).toBeUndefined();
    expect(questionRun().ended).toBe("failed");
  });
});
