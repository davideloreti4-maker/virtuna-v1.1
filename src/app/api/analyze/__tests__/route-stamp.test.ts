/**
 * route-stamp.test.ts — a video test's question names its run (spec 2026-12-07 §4): once `/api/analyze`
 * has the run's id it stamps it on the question the composer stored (`skill: "test"`), so a creator who
 * leaves mid-run and comes back sees the running card, not "Thinking".
 *
 * The route, the stamp (lib/run-steps/question-run.ts), the message helpers and the card builder are
 * real; the messages table is the in-memory stand-in, read back here. The other stand-ins are I/O: the
 * engine pack (held open so the run is seen mid-way), the prediction cache, the rest of the Supabase
 * clients, the thread lookup, keyframe signing and corpus search.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn() }));
vi.mock("@google/genai", () => ({
  Type: { STRING: "STRING", NUMBER: "NUMBER", INTEGER: "INTEGER", BOOLEAN: "BOOLEAN", ARRAY: "ARRAY", OBJECT: "OBJECT" },
}));

/** A chainable, awaitable query: every builder method returns itself; awaiting or .single() gives `result`. */
function chain(result: { data: unknown; error: unknown } = { data: null, error: null }) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "in", "gte", "lte", "order", "limit", "insert", "upsert", "update", "delete", "neq", "not", "or"]) {
    q[m] = vi.fn(() => q);
  }
  q.single = vi.fn(async () => result);
  q.maybeSingle = vi.fn(async () => result);
  q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return q;
}

const SCORED_ROW = {
  id: "placeholder",
  user_id: "u1",
  overall_score: 72,
  deleted_at: null,
  variants: { apollo: { dimensions: [{ name: "hook", band: "strong", score: 87, lever: "Contrast", evidence: "Strong cold open." }], rewrites: [] } },
  heatmap: { segments: [{ idx: 0, t_start: 0, t_end: 3, label: "cold open", is_hook_zone: true, keyframe_uri: null }], personas: [] },
  counterfactuals: { suggestions: [] },
  verbatim: null,
};

let db: FakeMessagesDb;
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u1", is_anonymous: false } }, error: null })) },
    from: vi.fn((table: string) =>
      table === "messages" ? db.client.from(table) : table === "analysis_results" ? chain({ data: SCORED_ROW, error: null }) : chain(),
    ),
  })),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({
    from: vi.fn((table: string) => (table === "messages" ? db.client.from(table) : chain({ data: { analysis_count: 0 }, error: null }))),
    storage: { from: vi.fn(() => ({ remove: vi.fn() })) },
    rpc: vi.fn(async () => ({ error: null })),
  })),
}));

const CHAT_A = { id: "chat-A", user_id: "u1", type: "open", reading_id: null, active_audience_id: null };
vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn(async () => CHAT_A),
  getOwnedOpenThread: vi.fn(async (_u: string, id: string) => (id === CHAT_A.id ? CHAT_A : null)),
  setThreadTitleIfEmpty: vi.fn(async () => {}),
}));

const keptAlive: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  after: (p: Promise<unknown>) => {
    keptAlive.push(p);
  },
}));
vi.mock("@/lib/billing/record-usage", () => ({ recordUsage: vi.fn(async () => {}) }));
vi.mock("@/lib/engine/filmstrip/storage", () => ({ signAnalysisFrames: vi.fn(async () => ({})) }));
vi.mock("@/lib/grounding/corpus-tool", () => ({
  executeCorpusSearch: vi.fn(async () => ({ content: "", examples: [], citable: [], record: {} })),
}));
vi.mock("@/lib/grounding/retrieve", () => ({ retrieveCachedExamples: vi.fn() }));

const RESULT = {
  overall_score: 0.72, confidence: 0.5, confidence_label: "MEDIUM", is_calibrated: false, behavioral_predictions: null,
  feature_vector: null, reasoning: "", warnings: [], predicted_engagement: null, factors: [], suggestions: [], rule_score: 0,
  trend_score: 0, gemini_score: 0, behavioral_score: 0, ml_score: 0, score_weights: {}, latency_ms: 100, cost_cents: 1,
  engine_version: "test", gemini_model: "x", deepseek_model: null, input_mode: "tiktok_url", has_video: true,
  signal_availability: {}, persona_behavioral_aggregate: null, persona_simulation_results: null, retrieval_score: 0,
  retrieval_evidence: [], platform_fit: null,
};
/** The engine, held open by each test: the run is mid-way until the test lets it go. */
let pipelineGate: Promise<void> = Promise.resolve();
vi.mock("@/lib/engine/packs", () => ({
  resolvePack: () => ({
    run: vi.fn(async () => {
      await pipelineGate;
      return { warnings: [], video_storage_path: null };
    }),
    scoring: { run: vi.fn(async () => RESULT) },
  }),
}));
vi.mock("@/lib/engine/cache/prediction-cache", () => ({
  computeContentHash: vi.fn(() => "hash"),
  lookupPredictionCache: vi.fn(async () => null),
  populatePredictionCache: vi.fn(),
}));

import { insertMessage, loadMessages } from "@/lib/threads/messages";

const ask = (text: string) => ({ type: "markdown", props: { text } });
/** The question the composer stores as a video test is sent (`/api/threads/user-turn`, `skill: "test"`). */
const storeVideoQuestion = (threadId: string) =>
  insertMessage(threadId, "user", [ask("https://www.tiktok.com/@creator/video/123")], undefined, {
    run: { skill: "test", startedAt: new Date(Date.now() - 3_000).toISOString(), steps: [] },
  });

let release: () => void = () => {};
beforeEach(() => {
  db = fakeMessagesDb();
  keptAlive.length = 0;
  pipelineGate = new Promise<void>((r) => (release = r));
});

/** Starts a run; resolves with the started frame's id and a reader for the rest of the stream. */
async function start(body: Record<string, unknown>): Promise<{ id: string; rest: () => Promise<string> }> {
  const { POST } = await import("@/app/api/analyze/route");
  const res = await POST(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input_mode: "tiktok_url", tiktok_url: "https://www.tiktok.com/@creator/video/123", content_type: "video", ...body }),
    }),
  );
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let out = "";
  let id: string | null = null;
  while (id === null) {
    const { done, value } = await reader.read();
    if (done) throw new Error(`stream ended before started: ${out}`);
    out += dec.decode(value);
    const m = out.match(/event: started\ndata: (\{[^\n]*\})/);
    if (m) id = (JSON.parse(m[1]!) as { id: string }).id;
  }
  const rest = async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return out;
      out += dec.decode(value);
    }
  };
  return { id, rest };
}

describe("POST /api/analyze — the video's question names its run", () => {
  it("started in its chat: the question takes the run's id while the run works, and the card lands under it", async () => {
    const question = await storeVideoQuestion("chat-A");
    const { id, rest } = await start({ thread_id: "chat-A" });
    // Mid-run (the engine is still held): a creator who comes back now finds the run's id on its question.
    await vi.waitFor(async () => {
      const [stored] = await loadMessages("chat-A");
      expect(stored!.run).toMatchObject({ skill: "test", analysisId: id });
    });
    release();
    expect(await rest()).toContain("event: complete");
    await Promise.all(keptAlive);
    const messages = await loadMessages("chat-A");
    expect(messages[0]!.id).toBe(question.id);
    expect(messages[0]!.blocks).toEqual([ask("https://www.tiktok.com/@creator/video/123")]);
    expect(messages[0]!.run!.analysisId).toBe(id);
    expect(messages.slice(1).map((m) => m.role)).toEqual(["assistant"]);
  });

  it("a run that names no chat (the board, the funnel): no question is stamped", async () => {
    await storeVideoQuestion("chat-A");
    const { rest } = await start({});
    release();
    await rest();
    await Promise.all(keptAlive);
    const [stored] = await loadMessages("chat-A");
    expect(stored!.run).not.toHaveProperty("analysisId");
  });

  it("a chat that is not the caller's own: nothing there is touched", async () => {
    await storeVideoQuestion("someone-elses");
    const before = structuredClone(db.tables.messages);
    const { rest } = await start({ thread_id: "someone-elses" });
    release();
    await rest();
    await Promise.all(keptAlive);
    expect(db.tables.messages).toEqual(before);
  });
});
