// src/app/api/tools/script/__tests__/route-steps.test.ts
/**
 * /api/tools/script reports its run as steps (spec 2026-12-07 §3.3), through the REAL runner. The case
 * that matters here: the runner CATCHES its writer's failure (a Qwen error or timeout) and returns no
 * card, so the route sends `done {count:0}` and no `error` frame — the run must still end, with the
 * cross where it stopped (§3.3a.4), live and on the question row. Qwen, retrieval, the query distiller
 * and the database are the I/O edges; the route, the runner, the grounding seam, the recorder and the
 * deriver are real.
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
// The carried line's own video, read by its row id (a database read): only a carried run reaches it.
vi.mock("@/lib/grounding/fetch-source", () => ({ fetchTeardownExample: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({
  kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })),
  withKcStamp: vi.fn((o: Record<string, unknown>) => ({ ...o, kcGenVersion: "gen.1.0.0" })),
  KC_PROVENANCE_FIELD: "kcGenVersion",
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { insertMessage, insertUserTurnUnlessRepeat, loadMessages } from "@/lib/threads/messages";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";
import { fetchTeardownExample } from "@/lib/grounding/fetch-source";
import { POST } from "@/app/api/tools/script/route";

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
const scriptResponse = {
  beats: [
    { label: "Hook", content: "I spent $40 on meal prep and regretted it.", timing: "0–3s", retentionMarker: "Stakes.", filming: "Close-up." },
    { label: "Setup", content: "Here is what changed.", timing: "3–15s", retentionMarker: "Loop." },
    { label: "Payoff", content: "It worked.", timing: "15–30s", retentionMarker: "Delivers." },
  ],
  openingBeatSeed: "I spent $40 on meal prep and regretted it.",
  personaStops: 8,
  stopQuote: "Go on.",
  sourceIndex: 0,
};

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
  new Request("http://localhost/api/tools/script", { method: "POST", body: JSON.stringify({ ask: "meal prep", platform: "tiktok" }), headers: { "Content-Type": "application/json" } });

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
  vi.stubEnv("GROUNDING_SCRIPT_ENABLED", "true");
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
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(scriptResponse) } }] });
  (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create } } });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tools/script — its steps, through the real runner", () => {
  it("found, picked, written on its beats; the card's row carries the list; the question row keeps the run", async () => {
    const raw = await readAll(await POST(request()));
    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Writing your script on its beats"],
      ["write", "done", "Wrote your script on its beats"],
    ]);
    // The compared video's cover on the find step (the route hands the seam's report to its recorder);
    // the picked video's views in its chip; the old look's one evidence frame unchanged.
    expect(framesOf(raw, "run-step")[1]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/cover.jpg" }] });
    expect((framesOf(raw, "run-step")[3]!.evidence as { source: { metric?: string } }).source.metric).toBe("2.1M views");
    expect(framesOf(raw, "evidence").map((e) => (e.items as unknown[]).length)).toEqual([1]);
    const answer = (insertMessage as Mock).mock.calls.find((c) => c[1] === "assistant")!;
    expect((answer[4] as { steps: Array<{ id: string }> }).steps.map((s) => s.id)).toEqual(["find", "source", "write"]);
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { run: { skill: string; ended?: string } };
    expect(stored.run.skill).toBe("script");
    // Its answer rows are stored: the run is over (live sample D1).
    expect(stored.run.ended).toBe("done");
  });

  it("the writer fails and the runner swallows it (no card, no error frame): the write step is crossed live and stored, and the run is ended", async () => {
    (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create: vi.fn().mockRejectedValue(new Error("qwen down")) } } });
    const raw = await readAll(await POST(request()));

    // The runner caught it: the old look's frames are as before — a warning, done with no card, no error.
    expect(framesOf(raw, "error")).toHaveLength(0);
    expect(framesOf(raw, "done")).toEqual([{ count: 0 }]);
    expect(String((framesOf(raw, "warning")[0]!.warnings as string[])[0])).toContain("Script generation failed");

    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Writing your script on its beats"],
      ["write", "failed", "Writing your script on its beats"],
    ]);
    // The cross goes out before the run's `done`.
    expect(raw.indexOf('"status":"failed"')).toBeLessThan(raw.indexOf("event: done\n"));

    expect((insertMessage as Mock).mock.calls.some((c) => c[1] === "assistant")).toBe(false);
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as {
      blocks: unknown[];
      run: { ended?: string; steps: Array<{ id: string; status: string; evidence?: { source?: unknown } }> };
    };
    expect(stored.blocks).toEqual(QUESTION.body.blocks);
    expect(stored.run.ended).toBe("failed");
    expect(stored.run.steps.map((s) => [s.id, s.status])).toEqual([
      ["find", "done"],
      ["source", "done"],
      ["write", "failed"],
    ]);
    // The picked video's handle and views reach the live frame and the question row a reload reads.
    const chip = expect.objectContaining({ handle: "nia.makes", metric: "2.1M views" });
    expect((framesOf(raw, "run-step").find((s) => s.id === "source")!.evidence as { source: unknown }).source).toEqual(chip);
    expect(stored.run.steps.find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
  });

  it("a script from a carried hook: the find step fetches the video the hook was built on (no covers), and builds on the same video", async () => {
    const line = "I spent $40 on meal prep and regretted it.";
    // The thread's own hook card names the video its line was built on (anchor-source.ts reads it).
    (loadMessages as Mock).mockResolvedValueOnce([{ role: "assistant", blocks: [{ type: "hook-card", props: { hookLine: line, proof: { teardownId: "td-1" } } }] }]);
    (fetchTeardownExample as Mock).mockResolvedValueOnce(SOURCE);
    const carried = new Request("http://localhost/api/tools/script", {
      method: "POST",
      body: JSON.stringify({ ask: "", platform: "tiktok", anchor: line }),
      headers: { "Content-Type": "application/json" },
    });
    const raw = await readAll(await POST(carried));

    expect(fetchTeardownExample).toHaveBeenCalledWith("td-1");
    expect(retrieveCachedExamples).not.toHaveBeenCalled();
    const steps = framesOf(raw, "run-step");
    expect(steps.map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Finding the video it was built on"],
      ["find", "done", "Found the video it was built on"],
      ["source", "done", "Building on the same video"],
      ["write", "active", "Writing your script on its beats"],
      ["write", "done", "Wrote your script on its beats"],
    ]);
    // A carried run looked nothing through: no row of covers; the video and its views in the chip. The find
    // step is lit with its empty slots, and the seam says it is carried in the same tick: no slot after that.
    expect(steps[0]!.evidence).toEqual({ slots: 6 });
    expect(steps.slice(1, 3).every((s) => s.evidence === undefined)).toBe(true);
    expect((steps[3]!.evidence as { source: { handle: string; metric?: string } }).source).toMatchObject({ handle: "nia.makes", metric: "2.1M views" });
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { run: { steps: Array<{ id: string; words: string; evidence?: { source?: unknown } }> } };
    expect(stored.run.steps.find((s) => s.id === "source")).toMatchObject({
      words: "Building on the same video",
      evidence: { source: { handle: "nia.makes", metric: "2.1M views" } },
    });
  });
});
