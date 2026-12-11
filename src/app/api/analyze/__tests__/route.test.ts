/**
 * Integration tests for /api/analyze route handler — Phase 3.
 *
 * Coverage (matches 03-03-PLAN behavior matrix):
 * - Accept-header content negotiation (PIPE-04)
 * - Cache short-circuit (CACHE-02)
 * - Stage event forwarding (PIPE-02, PIPE-03)
 * - Provenance INSERT (PIPE-05, PIPE-06, CACHE-01)
 *
 * All engine + DB layers are mocked. Route is exercised via direct POST(req) calls.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// =====================================================
// Mock engine dependencies BEFORE importing the route
// =====================================================

vi.mock("@/lib/engine/pipeline", () => ({
  runPredictionPipeline: vi.fn(),
}));

vi.mock("@/lib/engine/aggregator", () => ({
  aggregateScores: vi.fn(),
}));

vi.mock("@/lib/engine/cache/prediction-cache", () => ({
  computeContentHash: vi.fn(() => "fake-hash-abc123"),
  lookupPredictionCache: vi.fn(),
  populatePredictionCache: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: vi.fn(),
  })),
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
  addBreadcrumb: vi.fn(),
}));

vi.mock("nanoid", () => ({
  nanoid: vi.fn(() => "test-req-id"),
}));

// The caller's open thread carries the pinned audience. The lookup reads a cookie and the
// database; in these tests it finds nothing (it rejects, and the route falls back to General)
// unless a test pins an audience.
const mockOpenThread = vi.fn();
vi.mock("@/lib/threads/threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/threads/threads")>()),
  createOpenThreadLazy: (userId: string) => mockOpenThread(userId),
}));

// =====================================================
// Mock Supabase auth + service clients
// =====================================================

const mockGetUser = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() =>
            Promise.resolve({ data: { virtuna_tier: "pro" }, error: null })
          ),
          maybeSingle: vi.fn(() =>
            Promise.resolve({ data: { storage_retention_opted_in: false }, error: null })
          ),
        })),
      })),
    })),
  })),
}));

const mockInsert = vi.fn(() => Promise.resolve({ error: null }));
// The bill: one reading_events row per DELIVERED Reading (lib/billing/record-usage.ts).
const mockLedgerInsert = vi.fn(() => Promise.resolve({ error: null }));
const mockUpsert = vi.fn(() => Promise.resolve({ error: null }));
const mockStorageRemove = vi.fn(() => Promise.resolve({ error: null }));

// Which stored runs reference an uploaded file. The orphan cleanup asks before it deletes:
// `.select("id").eq("user_id", …).eq("video_storage_path", …).limit(1)`. Empty = an orphan.
const mockReferencingRows = vi.fn((): Array<{ id: string }> => []);
const mockReferenceSelect = vi.fn(() => ({
  eq: vi.fn(() => ({
    eq: vi.fn(() => ({
      limit: vi.fn(() => Promise.resolve({ data: mockReferencingRows(), error: null })),
    })),
  })),
}));

// Fix 1 — spy on analysis_results UPDATE call (SSE path persists score before event:complete)
const mockUpdateEq = vi.fn(() => ({ eq: vi.fn(() => Promise.resolve({ error: null })) }));
const mockUpdate = vi.fn(() => ({ eq: mockUpdateEq }));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({
    from: vi.fn((table: string) => {
      if (table === "analysis_results") {
        return {
          insert: mockInsert,
          upsert: mockUpsert,
          update: mockUpdate,
          select: mockReferenceSelect,
        };
      }
      if (table === "usage_tracking") {
        // Route uses .select().eq().eq().eq().single() then .upsert() on this table
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn(() =>
                    Promise.resolve({
                      data: { analysis_count: 0 },
                      error: null,
                    })
                  ),
                })),
              })),
            })),
          })),
          upsert: mockUpsert,
        };
      }
      if (table === "reading_events") {
        return { insert: mockLedgerInsert };
      }
      return {};
    }),
    storage: {
      from: vi.fn(() => ({ remove: mockStorageRemove })),
    },
    rpc: vi.fn(() => ({
      catch: vi.fn(() => Promise.resolve()),
    })),
  })),
}));

// =====================================================
// Imports (after mocks)
// =====================================================

import { POST } from "../route";
import { runPredictionPipeline } from "@/lib/engine/pipeline";
import { aggregateScores } from "@/lib/engine/aggregator";
import {
  computeContentHash,
  lookupPredictionCache,
  populatePredictionCache,
} from "@/lib/engine/cache/prediction-cache";
import type { StageEventCallback } from "@/lib/engine/events";
import { resolveRunPlatform } from "@/lib/engine/platform-frame";
import { createHash } from "node:crypto";
import { LinkReadError } from "@/lib/engine/link-read-error";
import type { IngestErrorKind } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";

// =====================================================
// Test helpers
// =====================================================

const makeRequest = (
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
  url: string = "https://example.com/api/analyze"
): Request =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const validInput = {
  input_mode: "text",
  content_text: "This is a test piece of content for analysis.",
  content_type: "video",
};

// Minimal PipelineResult shape — only what route.ts accesses.
const fakePipelineResult = {
  ruleResult: {
    matched_rules: [
      {
        rule_id: "rule-1",
        rule_name: "test rule",
        score: 8,
        max_score: 10,
        tier: "regex",
      },
    ],
  },
  warnings: [],
};

// Minimal PredictionResult shape — only what route.ts persists / returns.
const fakeFinalResult = {
  overall_score: 80,
  confidence: 0.85,
  confidence_label: "HIGH",
  behavioral_predictions: {},
  feature_vector: {},
  reasoning: "fake reasoning",
  warnings: [],
  predicted_engagement: { likes: 0, comments: 0, shares: 0, saves: 0, views: 0 },
  factors: [],
  suggestions: [],
  rule_score: 55,
  trend_score: 30,
  gemini_score: 70,
  behavioral_score: 60,
  ml_score: 0,
  score_weights: { behavioral: 0.35, gemini: 0.25, ml: 0.15, rules: 0.15, trends: 0.10 },
  latency_ms: 1500,
  cost_cents: 0.5,
  engine_version: "3.0.0",
  gemini_model: "gemini-2.5-flash",
  deepseek_model: "deepseek-chat",
  input_mode: "text",
  has_video: false,
  signal_availability: {
    behavioral: true,
    gemini: true,
    ml: false,
    rules: true,
    trends: true,
    content_type: false,
    niche: false,
    personas: false,
  },
};

const readSSEPayload = async (res: Response): Promise<string> => {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let payload = "";
  let done = false;
  while (!done) {
    const r = await reader.read();
    if (r.value) payload += decoder.decode(r.value);
    done = r.done;
  }
  return payload;
};

// =====================================================
// Test setup
// =====================================================

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUser.mockResolvedValue({
    data: { user: { id: "user-1" } },
    error: null,
  });
  mockInsert.mockResolvedValue({ error: null });
  mockUpsert.mockResolvedValue({ error: null });
  // Fix 1 — reset update chain mock
  mockUpdateEq.mockReturnValue({ eq: vi.fn(() => Promise.resolve({ error: null })) });
  mockUpdate.mockReturnValue({ eq: mockUpdateEq });
  mockStorageRemove.mockResolvedValue({ error: null });
  mockReferencingRows.mockReturnValue([]);
  mockOpenThread.mockRejectedValue(new Error("no open thread in this test"));

  // Default: cache miss
  (lookupPredictionCache as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
    null
  );

  // Default: pipeline + aggregator return the fakes
  (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
    fakePipelineResult
  );
  (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
    fakeFinalResult
  );
});

// =====================================================
// PIPE-04 — Accept-header content negotiation
// =====================================================

describe("POST /api/analyze — Accept-header content negotiation (PIPE-04)", () => {
  it("returns SSE Content-Type when Accept: text/event-stream", async () => {
    const req = makeRequest(validInput, { Accept: "text/event-stream" });
    const res = await POST(req);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(res.headers.get("vary")).toContain("Accept");
    expect(res.headers.get("cache-control")).toContain("no-transform");
  });

  it("returns JSON Content-Type when Accept: application/json", async () => {
    const req = makeRequest(validInput, { Accept: "application/json" });
    const res = await POST(req);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = await res.json();
    expect(body.overall_score).toBe(80);
    // The stored row's id, as a cache hit's payload carries it: the caller names its result by it.
    expect(body.id).toBe("test-req-id");
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ id: "test-req-id" }));
  });

  it("a JSON answer whose row was not stored names no id", async () => {
    mockInsert.mockResolvedValueOnce({ error: { message: "insert refused" } } as never);
    const res = await POST(makeRequest(validInput, { Accept: "application/json" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.overall_score).toBe(80);
    expect(body).not.toHaveProperty("id");
  });

  it("defaults to SSE when Accept header is missing", async () => {
    const req = makeRequest(validInput);
    const res = await POST(req);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
  });
});

// =====================================================
// CACHE-02 — Cache short-circuit
// =====================================================

describe("POST /api/analyze — cache short-circuit (CACHE-02)", () => {
  it("returns cached JSON result without invoking pipeline on cache hit", async () => {
    (lookupPredictionCache as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      fakeFinalResult
    );
    const req = makeRequest(validInput, { Accept: "application/json" });
    const res = await POST(req);
    expect(runPredictionPipeline).not.toHaveBeenCalled();
    const body = await res.json();
    expect(body).toEqual(fakeFinalResult);
  });

  it("on SSE cache hit, emits single event: complete with cached payload", async () => {
    (lookupPredictionCache as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      fakeFinalResult
    );
    const req = makeRequest(validInput, { Accept: "text/event-stream" });
    const res = await POST(req);
    expect(runPredictionPipeline).not.toHaveBeenCalled();
    const payload = await readSSEPayload(res);
    expect(payload).toContain("event: complete");
    expect(payload).toContain('"overall_score":80');
  });

  it("bypassCache=true (via query param) skips cache lookup", async () => {
    const req = makeRequest(
      validInput,
      { Accept: "application/json" },
      "https://example.com/api/analyze?bypass_cache=true"
    );
    await POST(req);
    expect(lookupPredictionCache).toHaveBeenCalledWith(
      expect.any(String),
      "user-1",
      expect.objectContaining({ bypass: true })
    );
  });
});

// =====================================================
// PIPE-02 + PIPE-03 — Stage event forwarding
// =====================================================

describe("POST /api/analyze — stage event forwarding (PIPE-02, PIPE-03)", () => {
  it("passes onStageEvent callback into runPredictionPipeline (SSE path)", async () => {
    const req = makeRequest(validInput, { Accept: "text/event-stream" });
    const res = await POST(req);
    // Drain the stream so the start() async body runs to completion.
    await readSSEPayload(res);
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        onStageEvent: expect.any(Function),
        bypassCache: false,
      })
    );
  });

  it("emits event: stage messages on SSE stream when pipeline fires events", async () => {
    (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(
      async (
        _input: unknown,
        opts: { onStageEvent?: StageEventCallback }
      ) => {
        opts.onStageEvent?.({
          type: "stage_start",
          stage: "gemini_analysis",
          wave: 1,
          timestamp_ms: 0,
        });
        opts.onStageEvent?.({
          type: "stage_end",
          stage: "gemini_analysis",
          wave: 1,
          duration_ms: 100,
          cost_cents: 0,
          ok: true,
        });
        return fakePipelineResult;
      }
    );

    const req = makeRequest(validInput, { Accept: "text/event-stream" });
    const res = await POST(req);
    const payload = await readSSEPayload(res);
    expect(payload).toContain("event: stage");
    expect(payload).toContain('"stage":"gemini_analysis"');
    expect(payload).toContain('"type":"stage_start"');
    expect(payload).toContain('"type":"stage_end"');
  });

  it("preserves legacy event: phase envelope on the SSE stream (backwards compat)", async () => {
    const req = makeRequest(validInput, { Accept: "text/event-stream" });
    const res = await POST(req);
    const payload = await readSSEPayload(res);
    expect(payload).toContain("event: phase");
  });
});

// =====================================================
// PIPE-05 + PIPE-06 + CACHE-01 — Provenance INSERT
// =====================================================

describe("POST /api/analyze — provenance INSERT (PIPE-05, PIPE-06, CACHE-01)", () => {
  it("INSERTs content_hash + signal_availability columns into analysis_results", async () => {
    const req = makeRequest(validInput, { Accept: "application/json" });
    await POST(req);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        content_hash: "fake-hash-abc123",
        signal_availability: expect.objectContaining({
          behavioral: true,
          gemini: true,
        }),
        engine_version: "3.0.0",
      })
    );
  });

  it("hydrates L1 cache after successful INSERT (bypass=false on default path)", async () => {
    const req = makeRequest(validInput, { Accept: "application/json" });
    await POST(req);
    expect(populatePredictionCache).toHaveBeenCalledWith(
      "fake-hash-abc123",
      "user-1",
      expect.objectContaining({ overall_score: 80 }),
      expect.objectContaining({ bypass: false })
    );
  });

  it("propagates bypass=true to populatePredictionCache when bypass_cache=true", async () => {
    const req = makeRequest(
      validInput,
      { Accept: "application/json" },
      "https://example.com/api/analyze?bypass_cache=true"
    );
    await POST(req);
    expect(populatePredictionCache).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.any(Object),
      expect.objectContaining({ bypass: true })
    );
  });

  // Phase 6 Plan 06-06 (Note 7 / Q4 RESOLVED) — analysis_results.audio_description persistence
  it("INSERTs audio_description column when finalResult.audio_description is populated", async () => {
    (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...fakeFinalResult,
      audio_description: "upbeat hip-hop, 90 BPM, sampled female vocal hook",
    });
    const req = makeRequest(validInput, { Accept: "application/json" });
    await POST(req);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        audio_description: "upbeat hip-hop, 90 BPM, sampled female vocal hook",
      })
    );
  });

  it("INSERTs audio_description = null when finalResult.audio_description is null/undefined", async () => {
    // fakeFinalResult has no audio_description field → falsy ?? null path applies.
    const req = makeRequest(validInput, { Accept: "application/json" });
    await POST(req);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        audio_description: null,
      })
    );
  });
});

/** The caller has used up today's allowance: the route answers 429 before any engine spend. */
const mockDailyLimitReached = async () => {
  // Simulate rate limit: user subscription is "free", and today's count (50) is past its limit.
  // Override the auth client to return free tier + maxed usage count.
  const { createClient } = await import("@/lib/supabase/server");
  (createClient as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    auth: {
      getUser: () =>
        Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
    },
    from: vi.fn((table: string) => {
      if (table === "user_subscriptions") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(() =>
                Promise.resolve({ data: { virtuna_tier: "free" }, error: null })
              ),
            })),
          })),
        };
      }
      if (table === "creator_profiles") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(() =>
                Promise.resolve({ data: { storage_retention_opted_in: false }, error: null })
              ),
            })),
          })),
        };
      }
      return {};
    }),
  });
  // Override service client to return a usage count past the free limit.
  const { createServiceClient } = await import("@/lib/supabase/service");
  (createServiceClient as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({
    from: vi.fn((table: string) => {
      if (table === "usage_tracking") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  single: vi.fn(() =>
                    Promise.resolve({ data: { analysis_count: 50 }, error: null })
                  ),
                })),
              })),
            })),
          })),
          upsert: vi.fn(() => Promise.resolve({ error: null })),
        };
      }
      if (table === "analysis_results") {
        return {
          insert: mockInsert,
          upsert: mockUpsert,
          update: mockUpdate,
          select: mockReferenceSelect,
        };
      }
      return {};
    }),
    storage: {
      from: vi.fn(() => ({ remove: mockStorageRemove })),
    },
    rpc: vi.fn(() => Promise.resolve({ error: null })),
  });
};

// =====================================================
// Phase 3 (260528-nsb) — Storage cleanup on early-return branches (Mode A fix)
// =====================================================

describe("POST /api/analyze — storage cleanup on cache-hit (Mode A fix)", () => {
  const videoInput = {
    input_mode: "video_upload",
    video_storage_path: "user-1/abc.mp4",
    content_text: "This is a test piece of content for analysis.",
    content_type: "video",
  };

  it("cache-hit cleans up uploaded storage for opted-out user", async () => {
    (lookupPredictionCache as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      fakeFinalResult
    );
    // opted-out by default (storage_retention_opted_in = false per mock)
    const req = makeRequest(videoInput, { Accept: "application/json" });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockStorageRemove).toHaveBeenCalledWith(["user-1/abc.mp4"]);
  });

  it("cache-hit skips storage cleanup for opted-in user (retention active)", async () => {
    (lookupPredictionCache as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      fakeFinalResult
    );
    // Override the creator_profiles mock to return opted-in
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      auth: {
        getUser: () =>
          Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
      },
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() =>
              Promise.resolve({ data: { virtuna_tier: "pro" }, error: null })
            ),
            maybeSingle: vi.fn(() =>
              // opted-in = true
              Promise.resolve({ data: { storage_retention_opted_in: true }, error: null })
            ),
          })),
        })),
      })),
    });

    const req = makeRequest(videoInput, { Accept: "application/json" });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("rate-limit (429) cleans up uploaded storage for opted-out user", async () => {
    await mockDailyLimitReached();

    const req = makeRequest(videoInput, { Accept: "application/json" });
    const res = await POST(req);
    expect(res.status).toBe(429);
    expect(mockStorageRemove).toHaveBeenCalledWith(["user-1/abc.mp4"]);
  });

  it("pipeline-throw (JSON branch) cleans up uploaded storage for opted-out user", async () => {
    (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Gemini unavailable")
    );

    const req = makeRequest(videoInput, { Accept: "application/json" });
    // The outer catch (not JSON branch) handles this — validated IS available
    // because Zod parse succeeds. cleanupUploadedStorage runs in the SSE inner catch.
    // For JSON branch: pipeline throws → outer catch handles → validated IS set.
    // Note: this test exercises the outer catch path (after validated is set).
    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(mockStorageRemove).toHaveBeenCalledWith(["user-1/abc.mp4"]);
  });

  it("pipeline-throw (SSE branch) cleans up a fresh upload", async () => {
    (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Gemini unavailable")
    );

    const res = await POST(makeRequest(videoInput, { Accept: "text/event-stream" }));
    const payload = await readSSEPayload(res);
    expect(payload).toContain("event: error");
    expect(mockStorageRemove).toHaveBeenCalledWith(["user-1/abc.mp4"]);
  });
});

// =====================================================
// The cleanup only ever deletes the caller's own orphan
// =====================================================
// Two rules. (1) A path under another account's folder is refused at the door: the route
// works with the service client, so nothing downstream would stop it reading or deleting a
// stranger's video. (2) A file that a stored run still plays from is not an orphan: running a
// stored video again must not destroy it when that run is refused, cached or fails.

describe("POST /api/analyze — a video path that is not the caller's", () => {
  const foreignInput = {
    input_mode: "video_upload",
    video_storage_path: "user-2/theirs.mp4",
    content_text: "This is a test piece of content for analysis.",
    content_type: "video",
  };

  it("is refused with 403 before anything is analysed or deleted", async () => {
    const res = await POST(makeRequest(foreignInput, { Accept: "application/json" }));

    expect(res.status).toBe(403);
    expect(runPredictionPipeline).not.toHaveBeenCalled();
    expect(lookupPredictionCache).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("is refused on the SSE path too", async () => {
    const res = await POST(makeRequest(foreignInput, { Accept: "text/event-stream" }));

    expect(res.status).toBe(403);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it.each([
    ["a folder that only starts like the caller's", "user-12/abc.mp4"],
    ["a path that climbs out of the caller's folder", "user-1/../user-2/theirs.mp4"],
    ["a path with an empty folder", "user-1//abc.mp4"],
    ["a bare folder", "user-1/"],
    ["no folder at all", "abc.mp4"],
    // On its way to storage the path sits inside a URL, which reads these as "..".
    ["an escaped climb out of the caller's folder", "user-1/%2e%2e/user-2/theirs.mp4"],
    ["a half-escaped climb", "user-1/.%2E/user-2/theirs.mp4"],
    ["a backslash climb", "user-1/..\\user-2/theirs.mp4"],
    ["a climb hidden by a tab", "user-1/.\t./user-2/theirs.mp4"],
  ])("refuses %s", async (_name, path) => {
    const res = await POST(
      makeRequest({ ...foreignInput, video_storage_path: path }, { Accept: "application/json" })
    );

    expect(res.status).toBe(403);
    expect(runPredictionPipeline).not.toHaveBeenCalled();
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });
});

describe("POST /api/analyze — running a stored video again keeps its file", () => {
  const storedInput = {
    input_mode: "video_upload",
    video_storage_path: "user-1/stored.mp4",
    content_text: "This is a test piece of content for analysis.",
    content_type: "video",
  };

  beforeEach(() => {
    // An earlier run of this caller plays from the file.
    mockReferencingRows.mockReturnValue([{ id: "stored-run" }]);
  });

  it("when the daily limit refuses the run", async () => {
    await mockDailyLimitReached();

    const res = await POST(makeRequest(storedInput, { Accept: "application/json" }));

    expect(res.status).toBe(429);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("when the input is refused as invalid", async () => {
    const res = await POST(
      makeRequest({ ...storedInput, content_type: "not-a-type" }, { Accept: "application/json" })
    );

    expect(res.status).toBe(400);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("when the answer comes from the cache", async () => {
    (lookupPredictionCache as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      fakeFinalResult
    );

    const res = await POST(makeRequest(storedInput, { Accept: "application/json" }));

    expect(res.status).toBe(200);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("when the pipeline fails (JSON)", async () => {
    (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Gemini unavailable")
    );

    const res = await POST(makeRequest(storedInput, { Accept: "application/json" }));

    expect(res.status).toBe(500);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("when the pipeline fails (SSE)", async () => {
    (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Gemini unavailable")
    );

    const res = await POST(makeRequest(storedInput, { Accept: "text/event-stream" }));
    const payload = await readSSEPayload(res);

    expect(payload).toContain("event: error");
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });
});

// =====================================================
// Fix 1 (05-ux) — persist pipeline result via UPDATE before event:complete
// =====================================================

describe("POST /api/analyze — Fix 1: persist overall_score via UPDATE (SSE path)", () => {
  it("calls analysis_results.update with overall_score on the SSE path before event:complete", async () => {
    const req = makeRequest(validInput, { Accept: "text/event-stream" });
    const res = await POST(req);
    const payload = await readSSEPayload(res);

    // Verify the SSE stream completed
    expect(payload).toContain("event: complete");

    // Verify update was called with overall_score populated
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        overall_score: 80,
        confidence: 0.85,
        reasoning: "fake reasoning",
      })
    );
  });

  it("UPDATE is NOT called on the JSON path (JSON path uses UPSERT via buildInsertRow)", async () => {
    const req = makeRequest(validInput, { Accept: "application/json" });
    await POST(req);
    // JSON path goes through buildInsertRow INSERT — no explicit UPDATE needed
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("logs error when UPDATE fails but still emits event:complete (non-fatal)", async () => {
    // Simulate UPDATE failure — cast required because vi.fn infers from first call
    (mockUpdateEq as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      eq: vi.fn(() => Promise.resolve({ error: { message: "update failed" } })),
    });
    (mockUpdate as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({ eq: mockUpdateEq });

    const req = makeRequest(validInput, { Accept: "text/event-stream" });
    const res = await POST(req);
    const payload = await readSSEPayload(res);

    // SSE stream must still complete even when UPDATE fails
    expect(payload).toContain("event: complete");
  });
});

// =====================================================
// The funnel wall — the verdict seal (ONBOARDING-FUNNEL-DESIGN.md §0b②)
// =====================================================
// An anonymous /go visitor's Test runs the real pipeline FREE, but the reception
// read — the attention curve (which carries the would-stop %), the fold cast, the
// action intents, the engagement forecast — is what the $1 buys. It must be ABSENT
// from every response shape to an anonymous session: JSON, SSE complete, cache hit.

describe("POST /api/analyze — the funnel wall (verdict seal, §0b②)", () => {
  /** A final result that DOES carry the reception read the wall strips. */
  const receptionResult = {
    ...fakeFinalResult,
    heatmap: {
      segments: [],
      personas: [],
      weighted_curve: [0.8, 0.4],
      weights: { fyp: 0.65, niche: 0.2, loyalist: 0.1, cross_niche: 0.05 },
      weights_source: "default",
      weighted_hook_score: 0.61,
    },
    personas: [{ archetype: "skeptic", verdict: "scroll", quote: "gone early" }],
    persona_behavioral_aggregate: { share_pct: 30, save_pct: 20 },
  };

  /** An authed client for an ANONYMOUS session. It has to answer the DEMO ENTITLEMENT's meter:
   *  a HEAD count of delivered `reading_events` rows for the action, awaited off the builder
   *  itself (`.select(…).eq().eq().eq()`, no terminal call). Zero prior runs → the free Test is
   *  allowed. The demo fails CLOSED, so a builder that throws mid-chain 402s the request and the
   *  seal below is never exercised at all.
   *
   *  `plan` is the session's `user_subscriptions` row (null: nothing bought); every read of that table is
   *  recorded by the columns it asks for in `planReads`. `testsDelivered` is the demo meter's count. */
  const planReads: string[] = [];
  const anonClient = (plan: Record<string, unknown> | null = null, testsDelivered = 0) => {
    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => builder);
    builder.eq = vi.fn(() => builder);
    builder.gte = vi.fn(() => builder);
    builder.single = vi.fn(() => Promise.resolve({ data: null, error: null }));
    builder.maybeSingle = vi.fn(() => Promise.resolve({ data: null, error: null }));
    // No prior delivered runs — this visitor's one free Test is still owed to them.
    builder.then = (resolve: (v: unknown) => void) => resolve({ count: testsDelivered, error: null });
    const subscriptions = {
      select: vi.fn((columns: string) => {
        planReads.push(columns);
        const q: Record<string, unknown> = {};
        q.eq = vi.fn(() => q);
        q.maybeSingle = vi.fn(() => Promise.resolve({ data: plan, error: null }));
        return q;
      }),
    };

    return {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "anon-1", is_anonymous: true } },
          error: null,
        }),
      },
      from: vi.fn((table: string) => (table === "user_subscriptions" ? subscriptions : builder)),
      rpc: vi.fn(() => Promise.resolve({ data: 0, error: null })),
    };
  };
  beforeEach(() => {
    planReads.length = 0;
  });

  const parseCompleteEvent = (payload: string): Record<string, unknown> | null => {
    const m = payload.match(/event: complete\ndata: (.+)\n/);
    return m ? (JSON.parse(m[1]!) as Record<string, unknown>) : null;
  };

  it("JSON path: an anonymous response carries NO reception read, stamped verdict_sealed", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(anonClient());
    (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(receptionResult);

    const res = await POST(makeRequest(validInput, { Accept: "application/json" }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.verdict_sealed).toBe(true);
    expect(body.heatmap).toBeNull();
    expect(body.personas).toBeNull();
    expect(body.persona_behavioral_aggregate).toBeNull();
    expect(body.behavioral_predictions).toBeNull();
    expect(body.predicted_engagement).toBeNull();
    // The craft half survives, and so does the stored row's id.
    expect(body.overall_score).toBe(80);
    expect(body.id).toBe("test-req-id");
  });

  it("SSE path: the complete event to an anonymous session is sealed", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(anonClient());
    (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(receptionResult);

    const res = await POST(makeRequest(validInput));
    const payload = await readSSEPayload(res);
    const complete = parseCompleteEvent(payload);

    expect(complete).not.toBeNull();
    expect(complete!.verdict_sealed).toBe(true);
    expect(complete!.heatmap).toBeNull();
    expect(complete!.personas).toBeNull();
    expect(complete!.behavioral_predictions).toBeNull();
    expect(payload).not.toContain("weighted_curve");
  });

  it("cache hit: a cached verdict is sealed for an anonymous session too", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(anonClient());
    (lookupPredictionCache as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...receptionResult,
      id: "cached-1",
    });

    const res = await POST(makeRequest(validInput, { Accept: "application/json" }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.verdict_sealed).toBe(true);
    expect(body.heatmap).toBeNull();
    expect(body.personas).toBeNull();
  });

  // A $1 buyer stays anonymous until they confirm an email (spec 2026-12-10 part 2, "Unsealing paid buyers"). The
  // wall here reads the plan off the credit gate's verdict: one plan read, so the gate that admits the buyer as a
  // trialist and the wall that would seal them cannot disagree.
  describe("an anonymous BUYER (trial running)", () => {
    const trial = () => ({
      user_id: "anon-1",
      virtuna_tier: "free",
      trial_started_at: new Date(Date.now() - 60_000).toISOString(),
      trial_ends_at: new Date(Date.now() + 86_400_000).toISOString(),
    });

    it("JSON path: admitted as a trialist (not the demo, whose one Test is spent), the full reception read, no seal", async () => {
      const { createClient } = await import("@/lib/supabase/server");
      // The demo's one free Test is already delivered: read as the demo, this run would be a 402 `demo_used`.
      (createClient as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(anonClient(trial(), 1));
      (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(receptionResult);

      const res = await POST(makeRequest(validInput, { Accept: "application/json" }));
      expect(res.status).toBe(200);
      const body = await res.json();

      expect(aggregateScores).toHaveBeenCalled();
      expect(body.verdict_sealed).toBeUndefined();
      expect(body.heatmap.weighted_curve).toEqual([0.8, 0.4]);
      expect(body.personas).toHaveLength(1);
      expect(body.persona_behavioral_aggregate).toEqual({ share_pct: 30, save_pct: 20 });
      // The gate's read is the wall's: no read of the plan beyond it (the other is the daily ceiling's tier).
      expect(planReads.filter((columns) => columns === "*")).toHaveLength(1);
    });

    it("SSE path: the complete event carries the reception read", async () => {
      const { createClient } = await import("@/lib/supabase/server");
      (createClient as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(anonClient(trial()));
      (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(receptionResult);

      const complete = parseCompleteEvent(await readSSEPayload(await POST(makeRequest(validInput))));
      expect(complete).not.toBeNull();
      expect(complete!.verdict_sealed).toBeUndefined();
      expect((complete!.heatmap as { weighted_curve: number[] }).weighted_curve).toEqual([0.8, 0.4]);
    });

    it("the same visitor with the trial ended: sealed again, and the spent demo refuses the run", async () => {
      const { createClient } = await import("@/lib/supabase/server");
      const ended = { ...trial(), trial_started_at: "2026-12-01T11:00:00Z", trial_ends_at: "2026-12-04T11:00:00Z" };
      (createClient as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(anonClient(ended, 1));
      (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(receptionResult);

      const res = await POST(makeRequest(validInput, { Accept: "application/json" }));
      expect(res.status).toBe(402);
      expect(await res.json()).toMatchObject({ reason: "demo_used" });
      expect(aggregateScores).not.toHaveBeenCalled();
    });
  });

  it("a REAL session keeps the full reception read — the wall never narrows a customer", async () => {
    (aggregateScores as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(receptionResult);

    const res = await POST(makeRequest(validInput, { Accept: "application/json" }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.verdict_sealed).toBeUndefined();
    expect(body.heatmap).not.toBeNull();
    expect(body.heatmap.weighted_curve).toEqual([0.8, 0.4]);
    expect(body.personas).toHaveLength(1);
  });
});

// =====================================================
// MODE-01 — a custom audience refuses a video run; the upload is cleaned up like any orphan
// =====================================================

describe("POST /api/analyze — a run refused by the pinned audience", () => {
  const videoInput = {
    input_mode: "video_upload",
    video_storage_path: "user-1/abc.mp4",
    content_text: "This is a test piece of content for analysis.",
    content_type: "video",
  };

  /** The caller's thread is pinned to a custom (`mode: 'general'`) audience. */
  const pinCustomAudience = async () => {
    mockOpenThread.mockResolvedValue({ id: "thread-1", active_audience_id: "aud-panel" });
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      auth: {
        getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
      },
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() =>
              table === "audiences"
                ? Promise.resolve({
                    data: { id: "aud-panel", user_id: "user-1", name: "Hiring panel", mode: "general" },
                    error: null,
                  })
                : Promise.resolve({ data: { virtuna_tier: "pro" }, error: null })
            ),
            maybeSingle: vi.fn(() =>
              Promise.resolve({ data: { storage_retention_opted_in: false }, error: null })
            ),
          })),
        })),
      })),
    });
  };

  it("answers 400 without analysing, and removes the fresh upload", async () => {
    await pinCustomAudience();

    const res = await POST(makeRequest(videoInput, { Accept: "application/json" }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("skill_requires_socials_audience");
    expect(runPredictionPipeline).not.toHaveBeenCalled();
    expect(mockStorageRemove).toHaveBeenCalledWith(["user-1/abc.mp4"]);
  });

  it("keeps the file when the refused run was of a stored video", async () => {
    await pinCustomAudience();
    mockReferencingRows.mockReturnValue([{ id: "stored-run" }]);

    const res = await POST(makeRequest(videoInput, { Accept: "application/json" }));

    expect(res.status).toBe(400);
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("still refuses when the cleanup cannot reach storage", async () => {
    await pinCustomAudience();
    mockStorageRemove.mockRejectedValue(new Error("storage offline"));

    const res = await POST(makeRequest(videoInput, { Accept: "application/json" }));

    expect(res.status).toBe(400);
    expect(runPredictionPipeline).not.toHaveBeenCalled();
  });
});

// =====================================================
// Spec 2026-12-07 §2-C — Test by a TikTok or Instagram link
// =====================================================

describe("POST /api/analyze — a TikTok or Instagram video link", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";

  it.each([
    ["video_url", "video_url", "https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    ["video_url", "video_url", "https://example.com/?next=https://www.tiktok.com/@a/video/1"],
    ["tiktok_url", "tiktok_url", "https://tiktok.com.example.org/@creator/video/1"],
  ])("%s holding a link that is not TikTok or Instagram: 400 with the copy, nothing analysed", async (mode, field, link) => {
    const res = await POST(makeRequest({ input_mode: mode, [field]: link, content_type: "video" }, { Accept: "application/json" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Paste a TikTok or Instagram video link." });
    expect(runPredictionPipeline).not.toHaveBeenCalled();
  });

  it("an Instagram reel runs, and its row is a video_url row like a tiktok_url one", async () => {
    const res = await POST(makeRequest({ input_mode: "video_url", video_url: REEL, content_type: "video" }, { Accept: "text/event-stream" }));
    await readSSEPayload(res);
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "video_url", video_url: REEL }),
      expect.anything(),
    );
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "video_url", has_video: false, engine_version: "pending" }),
    );
  });

  it("an older client's tiktok_url still runs", async () => {
    const link = "https://www.tiktok.com/@creator/video/7460113355847362834";
    const res = await POST(makeRequest({ input_mode: "tiktok_url", tiktok_url: link, content_type: "video" }, { Accept: "application/json" }));
    expect(res.status).toBe(200);
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "tiktok_url", tiktok_url: link }),
      expect.anything(),
    );
  });

  it("an upload sent with platform 'instagram' reaches the engine with it", async () => {
    const res = await POST(
      makeRequest(
        { input_mode: "video_upload", video_storage_path: "user-1/clip.mp4", content_type: "video", platform: "instagram" },
        { Accept: "application/json" },
      ),
    );
    expect(res.status).toBe(200);
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "video_upload", platform: "instagram" }),
      expect.anything(),
    );
  });
});

describe("POST /api/analyze — the cache key carries an upload's Instagram platform (spec 2026-12-07 §2-D)", () => {
  const upload = { input_mode: "video_upload", video_storage_path: "user-1/clip.mp4", content_type: "video" };

  /**
   * The caller's thread is pinned to a social audience read from an account on `platform`.
   * `laterPlatform`: what every later read of the same pin finds (the pin moved mid-request).
   */
  const pinAudience = async (platform: string, laterPlatform: string = platform) => {
    mockOpenThread.mockResolvedValue({ id: "thread-1", active_audience_id: "aud-own" });
    const { createClient } = await import("@/lib/supabase/server");
    let audienceReads = 0;
    (createClient as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      auth: {
        getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
      },
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() =>
              table === "audiences"
                ? Promise.resolve({
                    data: {
                      id: "aud-own",
                      user_id: "user-1",
                      name: "@me",
                      mode: "socials",
                      platform: audienceReads++ === 0 ? platform : laterPlatform,
                    },
                    error: null,
                  })
                : Promise.resolve({ data: { virtuna_tier: "pro" }, error: null })
            ),
            maybeSingle: vi.fn(() =>
              Promise.resolve({ data: { storage_retention_opted_in: false }, error: null })
            ),
          })),
        })),
      })),
    });
  };

  it("an upload on an Instagram audience is hashed as Instagram", async () => {
    await pinAudience("instagram");
    await POST(makeRequest(upload, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "instagram");
  });

  it("an upload sent as Instagram is hashed as Instagram, on no pinned audience", async () => {
    await POST(makeRequest({ ...upload, platform: "instagram" }, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "instagram");
  });

  it("an upload on a TikTok audience, or on none, keeps the TikTok key", async () => {
    await pinAudience("tiktok");
    await POST(makeRequest(upload, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenLastCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "tiktok");
    mockOpenThread.mockRejectedValue(new Error("no open thread in this test"));
    await POST(makeRequest(upload, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenLastCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "tiktok");
  });

  it("an upload on an Instagram audience is stored under the Instagram key, and the engine is told Instagram", async () => {
    // The real hash for this run, so the stored key is the one Task 45 defines, not a stub's.
    const actual = await vi.importActual<typeof import("@/lib/engine/cache/prediction-cache")>(
      "@/lib/engine/cache/prediction-cache",
    );
    (computeContentHash as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(actual.computeContentHash);
    await pinAudience("instagram");

    const res = await POST(makeRequest(upload, { Accept: "application/json" }));

    expect(res.status).toBe(200);
    const instagramKey = createHash("sha256").update("user-1/clip.mp4::platform=instagram").digest("hex");
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ content_hash: instagramKey }));
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "video_upload", platform: "instagram" }),
      expect.anything(),
    );
  });

  it("a pin that moves after the guard's read changes nothing: the audience is read once, and the key and the engine agree", async () => {
    // The guard's read finds the Instagram audience; a later read would find a TikTok one. The run
    // reads the audience once (the guard's), so the engine is handed that same audience.
    await pinAudience("instagram", "tiktok");

    await POST(makeRequest(upload, { Accept: "application/json" }));

    expect(computeContentHash).toHaveBeenCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "instagram");
    const [input, opts] = (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(opts.audience.platform).toBe("instagram");
    // What the pipeline resolves from what it was handed (pipeline.ts, the run platform block).
    expect(
      resolveRunPlatform({
        input_mode: input.input_mode,
        linkPlatform: null,
        requested: input.platform,
        audiencePlatform: opts.audience.platform,
      }),
    ).toBe("instagram");
  });
});

describe("POST /api/analyze — a link whose video cannot be read ends unbilled (spec 2026-12-07 §4)", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
  const linkRun = (accept: string) =>
    POST(makeRequest({ input_mode: "video_url", video_url: REEL, content_type: "video" }, { Accept: accept }));
  const failWith = (kind: IngestErrorKind | null, platform: VideoPlatform) =>
    (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new LinkReadError(kind, platform, new Error("upstream said no")),
    );

  it("CONTROL: a delivered link run writes exactly one ledger row — the spy is live", async () => {
    await readSSEPayload(await linkRun("text/event-stream"));
    expect(mockLedgerInsert).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["not_found", "instagram", "reelUnavailable", "We couldn’t open that reel. It may be private or deleted. Nothing was charged."],
    ["no_media_url", "instagram", "reelIsPhoto", "That post is a photo. Paste a reel link. Nothing was charged."],
    ["download_failed", "instagram", "downloadFailed", "Couldn't read the video. Nothing was charged."],
    ["upstream_limit", "instagram", "upstreamLimit", "Attila can't read videos right now. Nothing was charged."],
    ["not_found", "tiktok", "videoUnavailable", "We couldn’t open that video. It may be private or deleted. Nothing was charged."],
    ["scrape_failed", "tiktok", null, "Couldn’t finish that read. Nothing was charged."],
    [null, "instagram", null, "Couldn’t finish that read. Nothing was charged."],
  ] as const)("%s on %s: one error frame naming %s, no result, no bill", async (kind, platform, cause, sentence) => {
    failWith(kind, platform);
    const payload = await readSSEPayload(await linkRun("text/event-stream"));
    expect(payload).toContain(`event: error\ndata: ${JSON.stringify({ error: sentence, cause })}\n\n`);
    expect(payload).not.toContain("event: complete");
    expect(aggregateScores).not.toHaveBeenCalled();
    expect(mockLedgerInsert).not.toHaveBeenCalled(); // no reading_events row: nothing charged
    expect(mockUpsert).not.toHaveBeenCalled(); // no result row, no daily usage count
    expect(populatePredictionCache).not.toHaveBeenCalled();
  });

  it("the JSON branch answers 422 with the same body, and bills nothing", async () => {
    failWith("not_found", "instagram");
    const res = await linkRun("application/json");
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "We couldn’t open that reel. It may be private or deleted. Nothing was charged.",
      cause: "reelUnavailable",
    });
    expect(mockLedgerInsert).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });
});
