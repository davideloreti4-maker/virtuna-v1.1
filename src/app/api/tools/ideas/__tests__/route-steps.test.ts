// src/app/api/tools/ideas/__tests__/route-steps.test.ts
/**
 * /api/tools/ideas reports its run as steps (spec 2026-12-07 §3.3), through the REAL runner. The case
 * that matters here: the writer returns no idea, so the runner ends Generating and returns no card; the
 * route sends `done {count:0}` and no `error` frame — the run must still end, its last step crossed (never
 * "Found ideas" with a check over no idea), live and on the question row. Qwen, retrieval, the query distiller and the database are the I/O edges;
 * the route, the runner, the grounding seam, the recorder and the deriver are real.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import type { RetrievedExample } from "@/lib/grounding/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

const shed = vi.hoisted(() => ({ corpus: false }));

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({
  insertMessage: vi.fn(),
  insertUserTurnUnlessRepeat: vi.fn(),
  loadMessages: vi.fn().mockResolvedValue([]),
}));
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
// The assembler as the runner's single-source tests stub it: the corpus rides the bundle unless a test
// sheds it (an over-cap bundle drops the corpus first; then the runner announces no source).
vi.mock("@/lib/kc/assembler", () => ({
  assembleBundle: vi.fn((input: { corpus?: string }) =>
    shed.corpus ? "PROFILE\n\nASK" : `PROFILE\n\nGrounded examples:\n<<<USER_CONTENT>>>\n${input.corpus ?? ""}\n<<<END_USER_CONTENT>>>\n\nASK`,
  ),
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
import { insertMessage, insertUserTurnUnlessRepeat } from "@/lib/threads/messages";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";
import { POST } from "@/app/api/tools/ideas/route";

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
const ideasResponse = (count: number) => ({
  ideas: Array.from({ length: count }, (_, i) => ({
    title: `Idea ${i + 1}`,
    angle: `Angle ${i + 1}`,
    mechanism: "Belief, then the reality.",
    seedHook: `Seed ${i + 1}`,
    needsTake: false,
    topic: `Topic ${i + 1}`,
    take: `Take ${i + 1}`,
    format: null,
    personaStops: 8,
    stopQuote: "Okay that's true.",
    sourceIndex: 0,
  })),
});

async function readAll(res: Response): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out += decoder.decode(value, { stream: true });
  }
}
const framesOf = (raw: string, name: string) =>
  raw
    .split("\n\n")
    .filter((f) => f.startsWith(`event: ${name}\n`))
    .map((f) => JSON.parse(f.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as Record<string, unknown>);
const request = () =>
  new Request("http://localhost/api/tools/ideas", { method: "POST", body: JSON.stringify({ ask: "meal prep", platform: "tiktok" }), headers: { "Content-Type": "application/json" } });

let db: FakeMessagesDb;
const QUESTION = {
  id: "q-1",
  thread_id: "thread-steps",
  role: "user",
  body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: "meal prep" } }] },
  created_at: "2026-12-07T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GROUNDING_IDEAS_ENABLED", "true");
  shed.corpus = false;
  db = fakeMessagesDb();
  db.tables.messages!.push(structuredClone(QUESTION));
  (createServiceClient as Mock).mockReturnValue(db.client);
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-steps", user_id: "user-123", active_audience_id: null });
  (insertUserTurnUnlessRepeat as Mock).mockResolvedValue(structuredClone(QUESTION));
  (insertMessage as Mock).mockResolvedValue({ id: "a-1" });
  (retrieveCachedExamples as Mock).mockResolvedValue({
    examples: [SOURCE],
    enough: true,
    stats: { matched: 1, good: 1, minRows: 1, minSimilarity: 0, rank: "structural", archetypes: 1 },
  });
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(ideasResponse(4)) } }] });
  (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create } } });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tools/ideas — its steps, through the real runner", () => {
  it("found, picked, ideas in its format; the cards row carries the list; the question row keeps the run", async () => {
    const raw = await readAll(await POST(request()));
    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Finding ideas in its format"],
      ["write", "done", "Found ideas in its format"],
    ]);
    // The compared video's cover on the find step (the route hands the seam's report to its recorder);
    // the picked video's views in its chip; the old look's one evidence frame unchanged.
    expect(framesOf(raw, "run-step")[1]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/cover.jpg" }] });
    expect((framesOf(raw, "run-step")[3]!.evidence as { source: { metric?: string } }).source.metric).toBe("2.1M views");
    expect(framesOf(raw, "evidence").map((e) => (e.items as unknown[]).length)).toEqual([1]);
    const answer = (insertMessage as Mock).mock.calls.find((c) => c[1] === "assistant")!;
    expect((answer[4] as { steps: Array<{ id: string }> }).steps.map((s) => s.id)).toEqual(["find", "source", "write"]);
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { run: { skill: string; ended?: string } };
    expect(stored.run.skill).toBe("ideas");
    // Its answer rows are stored: the run is over (live sample D1).
    expect(stored.run.ended).toBe("done");
  });

  it("the writer returns no idea (no card, no error frame): its last step gets the cross, live and stored, and the run is ended", async () => {
    (getQwenClient as Mock).mockReturnValue({
      chat: { completions: { create: vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(ideasResponse(0)) } }] }) } },
    });
    const raw = await readAll(await POST(request()));

    // The old look's frames are as before: done with no card, no error.
    expect(framesOf(raw, "error")).toHaveLength(0);
    expect(framesOf(raw, "done")).toEqual([{ count: 0 }]);
    // Every step had ended when the writing returned empty: the last one gets the cross, in the words it
    // showed while it worked — never "Found ideas" over no idea (spec §3.3a.4).
    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Finding ideas in its format"],
      ["write", "done", "Found ideas in its format"],
      ["write", "failed", "Finding ideas in its format"],
    ]);
    // The cross goes out before the run's `done`.
    expect(raw.indexOf('"status":"failed"')).toBeLessThan(raw.indexOf("event: done\n"));

    expect((insertMessage as Mock).mock.calls.some((c) => c[1] === "assistant")).toBe(false);
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as {
      run: { ended?: string; steps: Array<{ id: string; status: string; words: string; evidence?: { source?: unknown } }> };
    };
    expect(stored.run.ended).toBe("failed");
    expect(stored.run.steps.map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "failed", "Finding ideas in its format"],
    ]);
    // The picked video's handle and views reach the live frame and the question row a reload reads.
    const chip = expect.objectContaining({ handle: "nia.makes", metric: "2.1M views" });
    expect((framesOf(raw, "run-step").find((s) => s.id === "source")!.evidence as { source: unknown }).source).toEqual(chip);
    expect(stored.run.steps.find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
  });
});
