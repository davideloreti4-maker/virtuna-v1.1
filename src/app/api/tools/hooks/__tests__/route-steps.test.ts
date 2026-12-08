// src/app/api/tools/hooks/__tests__/route-steps.test.ts
/**
 * /api/tools/hooks reports its run as steps (spec 2026-12-07 §3.3), in the order the REAL runner reports
 * its boundaries: grounding lights and ends inside the seam, the runner announces the run's one video
 * (`source`) after assembly, then the writing. Qwen, retrieval, the query distiller and the database are
 * the I/O edges; the route, the runner, the grounding seam, the pick, the recorder and the deriver are
 * real. The question row lives in the in-memory store, so the progress write is read back.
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
import { POST } from "@/app/api/tools/hooks/route";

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
  new Request("http://localhost/api/tools/hooks", { method: "POST", body: JSON.stringify({ ask: "3 hooks for meal prep", platform: "tiktok", count: 3 }), headers: { "Content-Type": "application/json" } });

/** The in-memory store, its updates landing `ms` later (a real round trip), everything else as is. */
function slowUpdates(client: FakeMessagesDb["client"], ms: number): FakeMessagesDb["client"] {
  return {
    from: (table: string) => {
      const target = client.from(table) as Record<string | symbol, unknown>;
      let updating = false;
      const proxy: Record<string | symbol, unknown> = new Proxy(target, {
        get(t, key) {
          const value = t[key];
          if (key === "then" && updating) {
            return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
              new Promise((r) => setTimeout(r, ms)).then(() => (value as (a: unknown, b: unknown) => unknown).call(t, resolve, reject));
          }
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            if (key === "update") updating = true;
            const out = (value as (...a: unknown[]) => unknown).apply(t, args);
            return out === t ? proxy : out;
          };
        },
      });
      return proxy;
    },
  };
}

let db: FakeMessagesDb;
const QUESTION = {
  id: "q-1",
  thread_id: "thread-steps",
  role: "user",
  body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: "3 hooks for meal prep" } }] },
  created_at: "2026-12-07T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GROUNDING_HOOKS_ENABLED", "true");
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
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ hooks: [hook(1), hook(2), hook(3)] }) } }] });
  (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create } } });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tools/hooks — its steps, in the runner's real order", () => {
  it("found, picked, writing on its shape; the cards row carries the list; the question row keeps the run", async () => {
    const raw = await readAll(await POST(request()));

    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Writing hooks on its shape"],
      ["write", "done", "Wrote hooks on its shape"],
    ]);
    // The compared video's cover on the find step (Task 4a, through the real seam); the views in the chip.
    const steps = framesOf(raw, "run-step");
    expect(steps[1]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/cover.jpg" }] });
    expect(steps[2]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/cover.jpg" }] });
    expect(steps[3]!.evidence).toEqual({
      source: { handle: "nia.makes", image: "https://cdn.example/cover.jpg", href: SOURCE.videoUrl, metric: "2.1M views" },
    });
    // The find report reaches the recorder before the pick: its covers go out ahead of the run's one
    // `evidence` frame (the pick's own).
    const all = raw.split("\n\n").filter((f) => f.startsWith("event: "));
    const coversAt = all.findIndex((f) => f.startsWith("event: run-step\n") && f.includes('"items"'));
    expect(coversAt).toBeGreaterThan(-1);
    expect(coversAt).toBeLessThan(all.findIndex((f) => f.startsWith("event: evidence\n")));
    // The compared covers never ride an evidence frame: the old look's rail is unchanged.
    const evidence = framesOf(raw, "evidence");
    expect(evidence).toHaveLength(1);
    expect(evidence[0]!.items).toEqual([expect.objectContaining({ kind: "video", label: "nia.makes" })]);
    // The old look's frames still flow, unchanged.
    expect(framesOf(raw, "stage").length).toBeGreaterThanOrEqual(4);
    expect(framesOf(raw, "source")).toHaveLength(1);
    // Never a cross on a run that found its video.
    expect(framesOf(raw, "run-step").some((s) => s.status === "failed")).toBe(false);

    const answer = (insertMessage as Mock).mock.calls.find((c) => c[1] === "assistant")!;
    const answerSteps = (answer[4] as { steps: Array<{ id: string; evidence?: { source?: unknown } }> }).steps;
    expect(answerSteps.map((s) => s.id)).toEqual(["find", "source", "write"]);

    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as {
      blocks: unknown[];
      run: { skill: string; steps: Array<{ id: string; evidence?: { source?: unknown } }> };
    };
    expect(stored.blocks).toEqual(QUESTION.body.blocks);
    expect(stored.run.skill).toBe("hooks");
    expect(stored.run.steps).toHaveLength(3);
    // The picked video's handle and views reach both stored rows: the answer's list and the question's run.
    const chip = expect.objectContaining({ handle: "nia.makes", metric: "2.1M views" });
    expect(answerSteps.find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
    expect(stored.run.steps.find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
  });

  it("the assembler sheds the video: no source is announced, and the find step closes neutrally, never with a cross", async () => {
    shed.corpus = true;
    const raw = await readAll(await POST(request()));
    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "No proven video to build on"],
      ["write", "active", "Writing hooks"],
      ["write", "done", "Wrote hooks"],
    ]);
    // The compared cover showed while it looked; no picture beside a "no video" claim, live or stored.
    expect(framesOf(raw, "run-step")[1]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/cover.jpg" }] });
    expect(framesOf(raw, "run-step")[2]!.evidence).toBeUndefined();
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { run: { steps: Array<{ id: string; evidence?: unknown }> } };
    expect(stored.run.steps.find((s) => s.id === "find")!.evidence).toBeUndefined();
    expect(framesOf(raw, "source")).toHaveLength(0);
  });

  it("the stream closes only once the run's last progress write has landed (a slow database)", async () => {
    // Serverless may freeze the function once the response ends: a write still out then may never land.
    (createServiceClient as Mock).mockReturnValue(slowUpdates(db.client, 30));
    (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create: vi.fn().mockRejectedValue(new Error("qwen down")) } } });
    await readAll(await POST(request()));
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { run: { ended?: string; steps: Array<{ status: string }> } };
    expect(stored.run.ended).toBe("failed");
    expect(stored.run.steps.at(-1)!.status).toBe("failed");
  });

  it("the writer returns no hook (no card, no error frame): its last step gets the cross, live and stored, and the run is ended", async () => {
    (getQwenClient as Mock).mockReturnValue({
      chat: { completions: { create: vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ hooks: [] }) } }] }) } },
    });
    const raw = await readAll(await POST(request()));
    expect(framesOf(raw, "error")).toHaveLength(0);
    expect(framesOf(raw, "done")).toEqual([{ count: 0 }]);
    // Every step had ended: the last one gets the cross, in the words it showed while it worked — never
    // "Wrote hooks" over no hook.
    expect(framesOf(raw, "run-step").slice(-2).map((s) => [s.id, s.status, s.words])).toEqual([
      ["write", "done", "Wrote hooks on its shape"],
      ["write", "failed", "Writing hooks on its shape"],
    ]);
    expect((insertMessage as Mock).mock.calls.some((c) => c[1] === "assistant")).toBe(false);
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as {
      run: { ended?: string; steps: Array<{ id: string; status: string; words: string; evidence?: { source?: unknown } }> };
    };
    expect(stored.run.ended).toBe("failed");
    expect(stored.run.steps.map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "failed", "Writing hooks on its shape"],
    ]);
    // The picked video's handle and views reach the live frame and the question row a reload reads.
    const chip = expect.objectContaining({ handle: "nia.makes", metric: "2.1M views" });
    expect((framesOf(raw, "run-step").find((s) => s.id === "source")!.evidence as { source: unknown }).source).toEqual(chip);
    expect(stored.run.steps.find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
  });

  it("the writing fails: its cross streams, and the question's run is stored as failed", async () => {
    (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create: vi.fn().mockRejectedValue(new Error("qwen down")) } } });
    const raw = await readAll(await POST(request()));
    expect(framesOf(raw, "run-step").at(-1)).toMatchObject({ id: "write", status: "failed" });
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { run: { ended?: string } };
    expect(stored.run.ended).toBe("failed");
  });
});
