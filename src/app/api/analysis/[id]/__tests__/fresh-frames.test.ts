/**
 * GET /api/analysis/[id] re-signs a finished run's scene frames (the stored addresses die after 30
 * days; the files are kept). The storage call is the I/O boundary and is stubbed; the route and the
 * merge run for real.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/engine/optimal-post", () => ({ computeOptimalPostWindow: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/engine/filmstrip/storage", () => ({ signAnalysisFrames: vi.fn() }));

import { signAnalysisFrames } from "@/lib/engine/filmstrip/storage";
import { createClient } from "@/lib/supabase/server";

const mockCreateClient = createClient as ReturnType<typeof vi.fn>;
const mockSign = signAnalysisFrames as ReturnType<typeof vi.fn>;

function clientWith(row: Record<string, unknown>) {
  const single = vi.fn().mockResolvedValue({ data: row, error: null });
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u-1" } }, error: null }) },
    from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(() => ({ eq: vi.fn(() => ({ is: vi.fn(() => ({ single })) })) })) })) })),
  };
}

const DEAD = (i: number) => `https://storage.test/old/${i}.jpg?token=expired`;
const LIVE = (i: number) => `https://storage.test/new/${i}.jpg?token=fresh`;

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "an-1",
    user_id: "u-1",
    overall_score: 74,
    confidence: 0.8,
    engine_version: "3.23.0",
    signal_availability: { gemini: true, behavioral: true },
    heatmap: { segments: [], personas: [], weighted_curve: [] },
    optimal_post_window: { start_hour: 18, end_hour: 21 },
    variants: {
      apollo: { kept: true },
      filmstrip_segments: [0, 1].map((idx) => ({ idx, keyframe_uri: DEAD(idx) })),
    },
    created_at: "2026-10-01T12:00:00Z",
    deleted_at: null,
    ...overrides,
  };
}

async function get(): Promise<Record<string, unknown>> {
  const { GET } = await import("../route");
  const res = await GET(new Request("http://localhost/api/analysis/an-1"), { params: Promise.resolve({ id: "an-1" }) });
  expect(res.status).toBe(200);
  return res.json();
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/analysis/[id]: a finished run's frames open", () => {
  it("answers with the re-signed addresses, for a day, and keeps the rest of `variants`", async () => {
    mockCreateClient.mockResolvedValue(clientWith(row()));
    mockSign.mockResolvedValue({ 0: LIVE(0), 1: LIVE(1) });
    const body = await get();
    expect(mockSign).toHaveBeenCalledWith("an-1", 60 * 60 * 24);
    expect(body.variants).toEqual({
      apollo: { kept: true },
      filmstrip_segments: [0, 1].map((idx) => ({ idx, keyframe_uri: LIVE(idx) })),
    });
  });

  it("keeps the stored addresses when the re-sign finds nothing", async () => {
    mockCreateClient.mockResolvedValue(clientWith(row()));
    mockSign.mockResolvedValue({});
    const body = (await get()) as { variants: { filmstrip_segments: unknown } };
    expect(body.variants.filmstrip_segments).toEqual([0, 1].map((idx) => ({ idx, keyframe_uri: DEAD(idx) })));
  });

  it("does not re-sign a run that stored no frames, or one still in flight", async () => {
    mockCreateClient.mockResolvedValue(clientWith(row({ variants: { apollo: { kept: true } } })));
    await get();
    mockCreateClient.mockResolvedValue(clientWith(row({ overall_score: null, engine_version: "pending" })));
    await get();
    expect(mockSign).not.toHaveBeenCalled();
  });
});
