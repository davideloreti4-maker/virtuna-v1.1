/**
 * route.test.ts — POST /api/tools/react integration tests (Plan 13-01, Task 2).
 *
 * The thin type-to-room reaction route: fires ONE Flash text-mode reaction for an ad-hoc
 * thought and returns the real { fraction, scrollQuote } the client turns into a spotlight
 * + Lens (D-04). It MUST reuse the shipped Flash reaction primitive (NOT the markdown chat
 * route — Pitfall 1) and the shared buildReactionPanel niche-resolution path (NOT a generic
 * panel — Pitfall 2), or it returns prose / niche-blind Mixed and the moat reads as fake.
 *
 * Tests:
 *   - 401 when unauthenticated (CR-01 auth-first)
 *   - 400 on empty / whitespace-only text (Zod boundary), no Flash call fired
 *   - happy path → { fraction, scrollQuote } from aggregateFlash + lead stop-verdict quote
 *   - runFlashTextMode called with the resolved panel + audienceRepaint (niche discrimination wired)
 *   - audience resolved server-side from the open thread (never from the body)
 *   - 502 { error: "reaction_failed" } when the Flash primitive throws
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn(),
}));

vi.mock("@/lib/audience/audience-repo", async () => {
  const actual = await vi.importActual<typeof import("@/lib/audience/audience-repo")>(
    "@/lib/audience/audience-repo",
  );
  return {
    ...actual,
    getAudience: vi.fn(),
  };
});

vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({
  runFlashTextMode: vi.fn(),
}));

// The FLYWHEEL pin (opt-in, Ambient v2 Phase D) — mocked so no DB write runs; tests assert the
// route fires it ONLY when pin:true and with the right audience_id (null for a virtual audience).
vi.mock("@/lib/tools/runners/predicted-pin", () => ({
  pinPredictedSignature: vi.fn().mockResolvedValue(true),
}));

// The content-characterization LLM call is mocked; reactPopulation runs REAL (pure math) so the
// tests exercise the actual Stage 2 aggregate, not a stubbed shape.
vi.mock("@/lib/audience/characterize-content", () => ({
  characterizeContent: vi.fn(),
}));

// The thread WRITE boundary. Mocked so no DB insert runs, and so the ＋ door tests can assert the
// exact block the route emits — then hand that same block to the REAL validateBlock + the REAL
// descriptor builder, which is where the orphan-seal contract actually lives.
vi.mock("@/lib/threads/messages", () => ({
  insertMessage: vi.fn().mockResolvedValue(undefined),
}));

// buildReactionPanel is real (we want to assert the route wires the resolved panel through).
// resolveNicheKey + the helper run unmocked so a real niche resolves to a non-null panel.niche.

// ─── Fixtures ─────────────────────────────────────────────────────────────────

/** 10 personas: `stops` stop, rest scroll. First stop persona's quote is the lead. */
function makePersonas(stops: number) {
  return Array.from({ length: 10 }, (_, i) => ({
    archetype: `arch_${i}`,
    verdict: i < stops ? "stop" : "scroll",
    quote: `Quote from persona ${i}`,
  }));
}

/** A minimal calibrated audience whose signature carries v2 axes (drives the population path). */
function makeAudienceWithAxes() {
  const reaction = (interests: Record<string, number>, attentionSpan: number) => ({
    interests,
    hookSensitivity: 0.3,
    noveltyBias: 0.5,
    skepticism: 0.2,
    attentionSpan,
  });
  const behavior = { watchThrough: 0.5, sharePropensity: 0.3, commentPropensity: 0.3, savePropensity: 0.3 };
  return {
    id: "aud-calibrated",
    is_general: false,
    personas: [{ archetype: "lurker", repaint: "Scrollers" }],
    signature: {
      creator_persona: { content_description: "x", context: "x", writing_style_sample: "x", format_signature: "x" },
      audience: {
        follower_tier: "10k-100k",
        maturity: "established",
        temperature_mix: { cold: 0.5, warm: 0.3, hot: 0.2 },
        interest_tags: ["magic"],
        what_resonates: "x",
        what_falls_flat: "x",
        persona_weights: { fyp: 0.4, niche: 0.3, loyalist: 0.2, cross_niche: 0.1 },
        topic_vocab: ["spectacle", "craft"],
        personas: [
          { archetype: "lurker", share: 0.6, temperature: "cold", disposition: "scanner", reaction_frame: "x", evidence: "x", display_name: "Scrollers", reaction: reaction({}, 0.1), behavior },
          { archetype: "niche_deep_buyer", share: 0.4, temperature: "hot", disposition: "collector", reaction_frame: "x", evidence: "x", display_name: "Craft nerds", reaction: reaction({ craft: 0.9 }, 0.9), behavior },
        ],
      },
      summary: "x",
      provenance: { handle: "@x", scraped_at: "2026-07-16", videos_analyzed: 8, videos_watched: 4, sub_coverage: "6/8" },
    },
  };
}

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/tools/react", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

/** A createClient mock with auth + a creator_profiles select chain (niche_primary: fitness). */
function mockAuthedClient(userId = "user-123") {
  return {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } } }) },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi
      .fn()
      .mockResolvedValue({ data: { niche_primary: "fitness" }, error: null }),
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("POST /api/tools/react", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when user is not authenticated", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "what if I open with a question?" }));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("Unauthorized");
  });

  it("returns 400 on empty text and fires NO Flash call", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "" }));
    expect(res.status).toBe(400);
    expect(runFlashTextMode).not.toHaveBeenCalled();
  });

  it("returns 400 on whitespace-only text and fires NO Flash call", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "   \n\t  " }));
    expect(res.status).toBe(400);
    expect(runFlashTextMode).not.toHaveBeenCalled();
  });

  it("happy path → { fraction, scrollQuote } from aggregateFlash + lead stop quote", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { characterizeContent } = await import("@/lib/audience/characterize-content");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null, // General default → the generic BASELINE signature (has axes)
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) }, // 6 stop → "6/10 stop"
      warnings: [],
    });
    // General now rides the generic baseline signature (has v2 axes) → characterize IS invoked.
    // A null content vector is the honest "no characterization" outcome → population stays null,
    // so this test still isolates the { fraction, scrollQuote } shape without a population.
    (characterizeContent as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "what if I open with a question?" }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.fraction).toBe("6/10 stop");
    expect(json.scrollQuote).toBe("Quote from persona 0"); // first stop-verdict persona
    // General has a baseline signature, but a null content vector → no projection → population null.
    expect(json.population).toBeNull();
  });

  it("computes the population projection when the resolved signature has v2 axes", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { getAudience } = await import("@/lib/audience/audience-repo");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { characterizeContent } = await import("@/lib/audience/characterize-content");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: "aud-calibrated",
    });
    (getAudience as ReturnType<typeof vi.fn>).mockResolvedValue(makeAudienceWithAxes());
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });
    // A strong spectacle hook → the pure scorer stops some individuals.
    (characterizeContent as ReturnType<typeof vi.fn>).mockResolvedValue({
      topics: { spectacle: 0.9 },
      hookStrength: 0.95,
      novelty: 0.5,
      hype: 0.1,
      slowness: 0.1,
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "I zipped open my wall like a tent." }));

    expect(res.status).toBe(200);
    const json = await res.json();
    // characterize was called with the signature's topic_vocab (the axis space).
    expect(characterizeContent).toHaveBeenCalledTimes(1);
    expect((characterizeContent as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toEqual([
      "spectacle",
      "craft",
    ]);
    // A REAL aggregate came back — a genuine distribution, not the 10's rollup.
    expect(json.population).toBeTruthy();
    expect(json.population.total).toBeGreaterThan(0);
    expect(json.population.stop + json.population.scroll).toBe(json.population.total);
    expect(json.population.segments.length).toBe(2);
    // The reaction ({fraction} from the 10) is UNCHANGED — population rides alongside it.
    expect(json.fraction).toBe("6/10 stop");
  });

  it("degrades gracefully — characterize throws → population null, reaction still 200", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { getAudience } = await import("@/lib/audience/audience-repo");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { characterizeContent } = await import("@/lib/audience/characterize-content");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: "aud-calibrated",
    });
    (getAudience as ReturnType<typeof vi.fn>).mockResolvedValue(makeAudienceWithAxes());
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(4) },
      warnings: [],
    });
    (characterizeContent as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("qwen down"));

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "a thought" }));

    expect(res.status).toBe(200); // the projection failing NEVER breaks the reaction
    const json = await res.json();
    expect(json.population).toBeNull();
    expect(json.fraction).toBe("4/10 stop");
  });

  it("calls runFlashTextMode with the resolved panel (niche discrimination wired, Pitfall 2)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(5) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    await POST(makeRequest({ text: "5 myths about protein, busted" }));

    expect(runFlashTextMode).toHaveBeenCalledTimes(1);
    const call = (runFlashTextMode as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const [text, framing, panel] = call;
    expect(text).toBe("5 myths about protein, busted");
    expect(framing).toBe("hook"); // default framing (RESEARCH A1)
    // The panel is the buildReactionPanel output — a real niche (fitness) resolves non-null.
    expect(panel).toBeTruthy();
    expect(panel.niche).not.toBeNull();
    expect(panel.contentType).toBeNull();
  });

  // ── ⑤'s ARM dials (2026-07-28) ───────────────────────────────────────────────
  // The ARM screen collected lens · slice · scene · N · fidelity and its caller discarded all
  // five, so every run was the audience default however the dials were set. These assert each
  // one now REACHES the engine — the specific failure being guarded is a silent no-op, which
  // no amount of green suite caught before, because nothing asserted the arguments.

  it("the lens reaches runFlashTextMode (⑤'s loud dial)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(5) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    await POST(makeRequest({ text: "a hook", lens: "share" }));

    const call = (runFlashTextMode as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(call[6]).toBe("share"); // the lens arg, not the framing and not the intent
  });

  it("omitting the lens sends the `stop` default — the byte-identical no-op", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(5) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    await POST(makeRequest({ text: "a hook" }));

    expect((runFlashTextMode as ReturnType<typeof vi.fn>).mock.calls[0]![6]).toBe("stop");
  });

  it('the scene "No feed" selects the general frame; TikTok keeps socials', async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(5) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    await POST(makeRequest({ text: "a hook", scene: "No feed" }));
    expect((runFlashTextMode as ReturnType<typeof vi.fn>).mock.calls[0]![5]).toBe("general");

    vi.clearAllMocks();
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(5) },
      warnings: [],
    });
    await POST(makeRequest({ text: "a hook", scene: "TikTok" }));
    expect((runFlashTextMode as ReturnType<typeof vi.fn>).mock.calls[0]![5]).toBe("socials");
  });

  it("a general-MODE audience takes the general frame whatever the scene says", async () => {
    // This route passed no domain at all until 2026-07-28 — it was the one text-mode caller
    // that ignored `audience.mode` and fed an analyst panel the TikTok-FYP prompt.
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { getAudience } = await import("@/lib/audience/audience-repo");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: "aud-panel",
    });
    (getAudience as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...makeAudienceWithAxes(),
      mode: "general",
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(5) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    await POST(makeRequest({ text: "a proposal", scene: "TikTok" }));

    expect((runFlashTextMode as ReturnType<typeof vi.fn>).mock.calls[0]![5]).toBe("general");
  });

  it("resolves the audience server-side from the open thread (never the body)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { getAudience } = await import("@/lib/audience/audience-repo");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: "aud-server-side",
    });
    (getAudience as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "aud-server-side",
      is_general: false,
      personas: [
        { archetype: "tough_crowd", repaint: "Skeptical regular" },
      ],
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(7) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    // Body carries a DIFFERENT audience id — it MUST be ignored (server resolves from the thread).
    await POST(makeRequest({ text: "test thought", audienceId: "aud-from-body-attack" }));

    // getAudience was called with the THREAD's active_audience_id, not the body value.
    expect(getAudience).toHaveBeenCalledTimes(1);
    expect((getAudience as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toBe("aud-server-side");

    // The resolved audience's repaint reached the Flash call (4th arg).
    const call = (runFlashTextMode as ReturnType<typeof vi.fn>).mock.calls[0]!;
    const audienceRepaint = call[3];
    expect(audienceRepaint).toEqual({ tough_crowd: "Skeptical regular" });
  });

  it("pin:true captures the flywheel vector with the persisted audience_id (Phase D relocation)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { getAudience } = await import("@/lib/audience/audience-repo");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { pinPredictedSignature } = await import("@/lib/tools/runners/predicted-pin");

    const client = mockAuthedClient();
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(client);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: "aud-real",
    });
    // A persisted audience (real user_id, no v2 axes → no population path) → pins its own id.
    (getAudience as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "aud-real",
      user_id: "creator-1",
      is_general: false,
      personas: [{ archetype: "tough_crowd", repaint: "Skeptical regular" }],
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(7) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "a deliberate sim", pin: true }));

    expect(res.status).toBe(200);
    expect(pinPredictedSignature).toHaveBeenCalledTimes(1);
    const [, personas, ctx] = (pinPredictedSignature as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(personas).toHaveLength(10); // the fired sim's personas, passed straight through
    expect(ctx).toEqual({ audienceId: "aud-real" });
  });

  it("pin:true on the General default pins a NULL audience_id (virtual constant, no DB row)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { pinPredictedSignature } = await import("@/lib/tools/runners/predicted-pin");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null, // General default → the virtual GENERAL_AUDIENCE (user_id __virtual__)
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(5) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "a general sim", pin: true }));

    expect(res.status).toBe(200);
    expect(pinPredictedSignature).toHaveBeenCalledTimes(1);
    const [, , ctx] = (pinPredictedSignature as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(ctx).toEqual({ audienceId: null });
  });

  it("omitting pin captures NOTHING — type-to-room stays ephemeral", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { pinPredictedSignature } = await import("@/lib/tools/runners/predicted-pin");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "just a passing thought" }));

    expect(res.status).toBe(200);
    expect(pinPredictedSignature).not.toHaveBeenCalled();
  });

  it("persist:true writes the sealed verdict to the thread (survives reload, Phase D)", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    // A client whose threads.update→eq resolves ok and captures the payload; profiles select works.
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
      from: vi.fn((table: string) =>
        table === "threads"
          ? { update }
          : {
              select: () => ({
                eq: () => ({ maybeSingle: () => Promise.resolve({ data: { niche_primary: "fitness" }, error: null }) }),
              }),
            },
      ),
    };
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(client);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null, // General → no getAudience; the seal still writes
      sim_seals: { "an older card": { pct: 30, band: "Weak", at: "old" } },
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) }, // 6/10 stop → 60%, band Strong
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "  my new hook  ", persist: true }));

    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledTimes(1);
    const payload = update.mock.calls[0]![0] as { sim_seals: Record<string, { pct: number; band: string }> };
    // merged (older seal kept) + the new one keyed by the TRIMMED stimulus
    expect(payload.sim_seals["an older card"]).toEqual({ pct: 30, band: "Weak", at: "old" });
    expect(payload.sim_seals["my new hook"]!.pct).toBe(60);
    expect(payload.sim_seals["my new hook"]!.band).toBe("Strong");
    expect(eq).toHaveBeenCalledWith("id", "thread-1");
  });

  it("a SLICED run seals the slice's own verdict, not the room's, and records which slice", async () => {
    // The whole point of the dial: asking about one slice and sealing the room's number would
    // answer a question nobody asked — and the two land in the same ranked column, so the seal
    // must also carry WHICH slice, or the row reads as a verdict on the whole audience.
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { getAudience } = await import("@/lib/audience/audience-repo");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { characterizeContent } = await import("@/lib/audience/characterize-content");

    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
      from: vi.fn((table: string) =>
        table === "threads"
          ? { update }
          : {
              select: () => ({
                eq: () => ({ maybeSingle: () => Promise.resolve({ data: { niche_primary: "fitness" }, error: null }) }),
              }),
            },
      ),
    });
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: "aud-calibrated",
    });
    (getAudience as ReturnType<typeof vi.fn>).mockResolvedValue(makeAudienceWithAxes());
    // 6/10 → the ROOM's fraction is 60%. The slice's number must not be this.
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });
    // A craft-heavy hook: `niche_deep_buyer` has craft interest 0.9 and a long attention span,
    // `lurker` has neither — so the two slices genuinely diverge rather than both tracking 60%.
    (characterizeContent as ReturnType<typeof vi.fn>).mockResolvedValue({
      topics: { craft: 0.95 },
      hookStrength: 0.9,
      novelty: 0.5,
      hype: 0.1,
      slowness: 0.1,
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(
      makeRequest({ text: "a craft hook", persist: true, segment: "niche_deep_buyer" }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.slice).toMatchObject({ archetype: "niche_deep_buyer", honored: true });

    // The sealed pct is the SLICE's stop rate, read from the projection's own per-archetype split.
    const seg = json.population.segments.find(
      (s: { archetype: string }) => s.archetype === "niche_deep_buyer",
    );
    const payload = update.mock.calls[0]![0] as {
      sim_seals: Record<string, { pct: number; band: string | null; slice?: { archetype: string; total: number } }>;
    };
    const seal = payload.sim_seals["a craft hook"]!;
    expect(seal.pct).toBe(seg.stopPct);
    expect(seal.slice).toEqual({ archetype: "niche_deep_buyer", total: seg.total });
    // The band describes the 10-persona ROOM read and does not describe a slice, so it is not
    // borrowed onto one.
    expect(seal.band).toBeNull();
  });

  it("an UN-HONOURABLE slice seals nothing — the room's number is not a stand-in", async () => {
    // No population (no v2 axes) ⇒ there is no slice verdict to give. Answering with the room's
    // number under the slice's name is the exact silent lie this whole lane exists to remove,
    // so the run comes back with a reason and the row stays honestly queued.
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
      from: vi.fn((table: string) =>
        table === "threads"
          ? { update }
          : {
              select: () => ({
                eq: () => ({ maybeSingle: () => Promise.resolve({ data: { niche_primary: "fitness" }, error: null }) }),
              }),
            },
      ),
    });
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null, // General → no calibrated signature for this slice
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(
      makeRequest({ text: "a hook", persist: true, segment: "no_such_archetype" }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.slice.honored).toBe(false);
    expect(json.slice.reason).toBeTruthy();
    // NOTHING was sealed — not the room's 60% wearing the slice's name.
    expect(update).not.toHaveBeenCalled();
  });

  it("omitting the segment records no slice — and with NO projection, the room's fraction seals", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { characterizeContent } = await import("@/lib/audience/characterize-content");
    // No content vector ⇒ no population ⇒ the seal falls back to the honest 10-vote fraction.
    // (Set explicitly: an earlier test's mockResolvedValue would otherwise leak a vector in and
    // this test would silently measure the projection path instead of the fallback.)
    (characterizeContent as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
      from: vi.fn((table: string) =>
        table === "threads"
          ? { update }
          : {
              select: () => ({
                eq: () => ({ maybeSingle: () => Promise.resolve({ data: { niche_primary: "fitness" }, error: null }) }),
              }),
            },
      ),
    });
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "a hook", persist: true }));

    const json = await res.json();
    expect(json.slice).toBeNull();
    const payload = update.mock.calls[0]![0] as {
      sim_seals: Record<string, { pct: number; band: string | null; slice?: unknown }>;
    };
    expect(payload.sim_seals["a hook"]!.pct).toBe(60); // the room's 6/10
    expect(payload.sim_seals["a hook"]!.band).toBe("Strong");
    expect(payload.sim_seals["a hook"]!.slice).toBeUndefined();
  });

  it("a run WITH a population seals the projection's one-decimal rate, not the 10-vote's clean multiple of ten", async () => {
    // The flash fraction is a real 10-persona vote, but as a percentage it is always 10/20/…/60 —
    // and a board of clean multiples of ten reads as fabricated (owner ask 2026-08-16). Every run
    // that projected a population must seal the projection's own stop rate instead.
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { getAudience } = await import("@/lib/audience/audience-repo");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { characterizeContent } = await import("@/lib/audience/characterize-content");

    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
      from: vi.fn((table: string) =>
        table === "threads"
          ? { update }
          : {
              select: () => ({
                eq: () => ({ maybeSingle: () => Promise.resolve({ data: { niche_primary: "fitness" }, error: null }) }),
              }),
            },
      ),
    });
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: "aud-calibrated",
    });
    (getAudience as ReturnType<typeof vi.fn>).mockResolvedValue(makeAudienceWithAxes());
    // 6/10 → the flash fraction is exactly 60%. The seal must NOT be this number.
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });
    (characterizeContent as ReturnType<typeof vi.fn>).mockResolvedValue({
      topics: { craft: 0.95 },
      hookStrength: 0.9,
      novelty: 0.5,
      hype: 0.1,
      slowness: 0.1,
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "a hook with depth", persist: true }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.population).toBeTruthy();
    const payload = update.mock.calls[0]![0] as {
      sim_seals: Record<string, { pct: number; band: string | null }>;
    };
    const seal = payload.sim_seals["a hook with depth"]!;
    // The projection's rate, at the projection's own resolution — not the vote's 60.
    expect(seal.pct).toBe(json.population.stopPct);
    // The rate is stop/total to ONE decimal; asserting the arithmetic pins the resolution.
    expect(seal.pct).toBe(Math.round((1000 * json.population.stop) / json.population.total) / 10);
  });

  it("omitting persist writes NO seal — type-to-room leaves the thread untouched", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
      from: vi.fn((table: string) =>
        table === "threads"
          ? { update }
          : {
              select: () => ({
                eq: () => ({ maybeSingle: () => Promise.resolve({ data: { niche_primary: "fitness" }, error: null }) }),
              }),
            },
      ),
    };
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(client);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
      sim_seals: {},
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "just a thought" }));

    expect(res.status).toBe(200);
    expect(update).not.toHaveBeenCalled();
  });

  it("returns 502 { error: 'reaction_failed' } when the Flash primitive throws", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");

    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(mockAuthedClient());
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("runFlashTextMode: call failed — boom"),
    );

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "this will fail" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toBe("reaction_failed");
  });
});

// ─── The funnel wall — the verdict seal (ONBOARDING-FUNNEL-DESIGN.md §0b②) ────
// A react run IS a simulation verdict. For an anonymous /go visitor the verdict is
// what the $1 buys, so the route refuses BEFORE any engine call or credit spend —
// the client's watcher drops and the row stays honestly queued.

describe("POST /api/tools/react — the funnel wall (verdict seal, §0b②)", () => {
  // The file's clearing beforeEach lives inside the main describe above — clear here too,
  // or the engine-call spies still carry the earlier tests' invocations.
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuses an anonymous session with no plan with 403 verdict_sealed before ANY engine call", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: { id: "anon-1", is_anonymous: true } } }),
      },
      // The wall's plan read (product-seal.ts): no `user_subscriptions` row, so nothing bought.
      from: vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) })),
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(makeRequest({ text: "a thought worth reacting to" }));

    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("verdict_sealed");

    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { characterizeContent } = await import("@/lib/audience/characterize-content");
    expect(runFlashTextMode).not.toHaveBeenCalled();
    expect(characterizeContent).not.toHaveBeenCalled();
  });
});

// ─── The ＋ door's card (Phase 4) ────────────────────────────────────────────────
/**
 * THE ORPHAN-SEAL TRAP, locked shut.
 *
 * `persist:true` writes a SEAL and nothing else. A seal is only ever READ through a descriptor
 * (`snapshotFor` → `descriptors.find(...)` → `persistedSeals[d.conceptText.trim()]`) and
 * descriptors are built ONLY from rendered card blocks (`buildAmbientDescriptors`). So a stimulus
 * the creator brought through the ＋ door had no block ⇒ no descriptor ⇒ a measured verdict that
 * rendered NOWHERE. `card:true` is the half that closes it.
 *
 * The load-bearing assertion is the IDENTITY: the block's `stimulus` and the seal's KEY must be
 * the same string. If those ever drift the row silently falls back to queued — a wrong number
 * would be loud, a missing row is not.
 */
describe("POST /api/tools/react — card:true (the ＋ door's thread card)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** A client whose threads.update captures the seal payload; profiles select resolves. */
  function clientCapturingSeal() {
    const eq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn().mockReturnValue({ eq });
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
      from: vi.fn((table: string) =>
        table === "threads"
          ? { update }
          : {
              select: () => ({
                eq: () => ({ maybeSingle: () => Promise.resolve({ data: { niche_primary: "fitness" }, error: null }) }),
              }),
            },
      ),
    };
    return { client, update };
  }

  it("inserts a brought-card whose stimulus IS the seal key — the link that de-orphans the row", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { insertMessage } = await import("@/lib/threads/messages");
    const { validateBlock } = await import("@/lib/tools/block-registry");

    const { client, update } = clientCapturingSeal();
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(client);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
      sim_seals: {},
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) }, // 6/10 stop → Strong
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    const res = await POST(
      makeRequest({
        text: "  a script I wrote myself  ",
        pin: true,
        persist: true,
        card: true,
        cardKind: "script",
        lens: "finish",
        scene: "TikTok",
      }),
    );
    expect(res.status).toBe(200);

    // ONE assistant message, carrying exactly the brought card (no run-header: its `skill` is the
    // display namespace and a brought stimulus is not one of those skills — that cast is F-017).
    expect(insertMessage).toHaveBeenCalledTimes(1);
    const [threadId, role, blocks] = (insertMessage as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(threadId).toBe("thread-1");
    expect(role).toBe("assistant");
    expect(blocks).toHaveLength(1);

    const block = blocks[0] as { type: string; props: Record<string, unknown> };
    expect(block.type).toBe("brought-card");
    // It must survive the write boundary it is about to be handed to (insertMessage re-validates,
    // and a rejected block would be dropped SILENTLY — the row would simply never appear).
    expect(validateBlock(block).ok).toBe(true);

    // The measured run, as it ran: the lens that was armed, the room's real fraction, Flash.
    expect(block.props.kind).toBe("script");
    expect(block.props.lens).toBe("finish");
    expect(block.props.band).toBe("Strong");
    expect(block.props.fraction).toContain("6/10");
    expect(block.props.scene).toBe("TikTok");
    expect(block.props.model).toBe("sim1-flash");

    // ── THE LINK. The descriptor's concept text comes from `stimulus`; the seal is keyed by the
    // trimmed text. Same string ⇒ the row seals. Different ⇒ an orphan nothing renders.
    const sealPayload = update.mock.calls[0]![0] as { sim_seals: Record<string, unknown> };
    const sealKeys = Object.keys(sealPayload.sim_seals);
    expect(sealKeys).toEqual(["a script I wrote myself"]);
    expect(block.props.stimulus).toBe(sealKeys[0]);
  });

  it("the block feeds a real descriptor — the whole point of inserting it", async () => {
    // Proves the contract END TO END rather than by inspection: the block the route emits, run
    // through the SAME function the composer's ledger uses, must yield a descriptor whose
    // conceptText matches the seal key. A rename of `stimulus` on either side fails here.
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { insertMessage } = await import("@/lib/threads/messages");
    const { toAmbientDescriptor } = await import("@/components/app/home/ambient-descriptors");

    const { client, update } = clientCapturingSeal();
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(client);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
      sim_seals: {},
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(4) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    await POST(makeRequest({ text: "my own hook", persist: true, card: true }));

    const blocks = (insertMessage as ReturnType<typeof vi.fn>).mock.calls[0]![2] as unknown[];
    const descriptor = toAmbientDescriptor(blocks[0], 0);
    expect(descriptor).not.toBeNull();
    expect(descriptor!.kind).toBe("concept"); // not one of the four generated kinds
    const sealKey = Object.keys(
      (update.mock.calls[0]![0] as { sim_seals: Record<string, unknown> }).sim_seals,
    )[0];
    expect(descriptor!.conceptText.trim()).toBe(sealKey);
  });

  it("records an UN-HONOURED slice instead of letting the room's number pass for it", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { insertMessage } = await import("@/lib/threads/messages");

    const { client, update } = clientCapturingSeal();
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(client);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
      sim_seals: {},
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(7) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    // A slice this room does not have. (Note: General is NOT a slice-less audience — it projects
    // through the generic baseline signature, so asking for one of ITS archetypes is honoured. The
    // un-honourable case is a slice the projection has no segment for.)
    const res = await POST(
      makeRequest({
        text: "a draft for the builders",
        persist: true,
        card: true,
        segment: "no_such_archetype",
        segmentLabel: "Craft nerds",
      }),
    );
    expect(res.status).toBe(200);

    const block = (insertMessage as ReturnType<typeof vi.fn>).mock.calls[0]![2][0] as {
      props: { slice?: { honored: boolean; label: string; stopPct?: number; reason?: string } };
    };
    // The question is recorded as ASKED and UNANSWERED — with the reason, and with no number.
    expect(block.props.slice).toBeDefined();
    expect(block.props.slice!.honored).toBe(false);
    expect(block.props.slice!.label).toBe("Craft nerds");
    expect(block.props.slice!.stopPct).toBeUndefined();
    expect(block.props.slice!.reason).toBeTruthy();
    // And an un-honourable slice seals NOTHING (unchanged Phase-1 law) — no row, no verdict.
    expect(update).not.toHaveBeenCalled();
  });

  it("writes NO message without card:true — type-to-room and the ask verb stay ephemeral", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { runFlashTextMode } = await import("@/lib/engine/flash/run-flash-text-mode");
    const { insertMessage } = await import("@/lib/threads/messages");

    const { client } = clientCapturingSeal();
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue(client);
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "thread-1",
      active_audience_id: null,
      sim_seals: {},
    });
    (runFlashTextMode as ReturnType<typeof vi.fn>).mockResolvedValue({
      result: { personas: makePersonas(6) },
      warnings: [],
    });

    const { POST } = await import("@/app/api/tools/react/route");
    // The rail's own "Simulate →" (persist, no card): its stimulus ALREADY has a card — the one the
    // skill generated — so inserting a second would duplicate the row it is sealing.
    await POST(makeRequest({ text: "an existing card's text", pin: true, persist: true }));
    // The composer's ask verb: nothing persisted at all.
    await POST(makeRequest({ text: "just asking the room" }));

    expect(insertMessage).not.toHaveBeenCalled();
  });
});
