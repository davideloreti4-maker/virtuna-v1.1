// src/lib/tools/runners/__tests__/single-source.test.ts
/**
 * One proven video per run (owner 2026-12-07): when the grounding seam returns a `source`, every
 * item of the run carries its receipt — whatever the model said — and the model is never asked to
 * cite. Same mock topology as citation-guard-adapt.test.ts: Qwen and the seam are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { RetrievedExample } from "@/lib/grounding/types";
import type { GatherCorpusResult } from "@/lib/grounding/gather-for-run";

vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen3.7-plus",
  QWEN_FAST_MODEL: "qwen3.6-flash",
}));
vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({ runFlashTextMode: vi.fn(), runFlashTextModeBatch: vi.fn() }));
vi.mock("@/lib/audience/characterize-content", () => ({ characterizeContent: vi.fn() }));
vi.mock("@/lib/tools/runners/predicted-pin", () => ({ pinPredictedSignature: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/kc/assembler", () => ({
  assembleBundle: vi.fn(
    (input: { corpus?: string }) => `PROFILE\n\nGrounded examples:\n<<<USER_CONTENT>>>\n${input.corpus ?? ""}\n<<<END_USER_CONTENT>>>\n\nASK`,
  ),
}));
vi.mock("@/lib/grounding/gather-for-run", () => ({ gatherCorpusForRun: vi.fn() }));

const SOURCE: RetrievedExample = {
  teardownId: "td-1",
  handle: "study.with.nia",
  videoUrl: "https://www.tiktok.com/@study.with.nia/video/7300000000000000001",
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
const CORPUS = "GROUNDING — ONE real short-form video, torn down.\n\n1. MADLIB: I spent [amount] on [thing] and regretted it.";

function gathered(over: Partial<GatherCorpusResult> = {}): GatherCorpusResult {
  return { corpus: CORPUS, examples: [SOURCE], scrapeAvailable: false, warrant: "structural", grounded: true, adapted: false, source: SOURCE, ...over };
}

async function setGather(result: GatherCorpusResult) {
  const { gatherCorpusForRun } = await import("@/lib/grounding/gather-for-run");
  (gatherCorpusForRun as ReturnType<typeof vi.fn>).mockResolvedValue(result);
  return gatherCorpusForRun as ReturnType<typeof vi.fn>;
}

async function setQwen(response: unknown) {
  const { getQwenClient } = await import("@/lib/engine/qwen/client");
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(response) } }] });
  (getQwenClient as ReturnType<typeof vi.fn>).mockReturnValue({ chat: { completions: { create } } });
  return create;
}

/** The system prompt (base prompt + output contract) of the n-th generate call. Read off the
 *  message itself: a JSON.stringify of the call escapes the quotes, so a `"sourceIndex": number`
 *  check against it passes whatever the contract says. */
function systemPrompt(create: ReturnType<typeof vi.fn>, n = 0): string {
  return (create.mock.calls[n]![0] as { messages: { content: string }[] }).messages[0]!.content;
}

const hook =(i: number, sourceIndex: number) => ({
  hookLine: `Hook line number ${i} about cheap student meals`,
  mechanism: "Confession first, then the fix.",
  seedHook: `Seed ${i}`,
  channel: "spoken",
  needsTake: false,
  personaStops: 8 - i,
  stopQuote: "Wait, how much?",
  sourceIndex,
});

beforeEach(() => vi.clearAllMocks());

describe("hooks — one source on every card", () => {
  it("every hook carries the run's source, even ones the model tagged 0", async () => {
    const gather = await setGather(gathered());
    const create = await setQwen({ hooks: [hook(1, 1), hook(2, 0), hook(3, 0)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "3 hooks", platform: "tiktok", profileRow: null, count: 3, sourceId: "td-1" });

    expect(blocks).toHaveLength(3);
    for (const b of blocks) {
      expect(b.props.proof).toMatchObject({ teardownId: "td-1", handle: "study.with.nia", spokenHook: SOURCE.spokenHook });
    }
    expect(gather).toHaveBeenCalledWith(expect.objectContaining({ single: true, pinnedSourceId: "td-1" }));
    // The model is not asked to cite: the output contract has no sourceIndex field.
    expect(systemPrompt(create)).not.toContain('"sourceIndex": number');
    // The attribution line counts the run's source as a receipt on every card.
    expect(info).toHaveBeenCalledWith(expect.stringContaining("[attribution] hooks: kept 3/3"));
    info.mockRestore();
  });

  it("with no source (old seam result) the old attribution path still runs", async () => {
    await setGather(gathered({ source: undefined }));
    const create = await setQwen({ hooks: [hook(1, 0)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "1 hook", platform: "tiktok", profileRow: null, count: 1 });
    expect(blocks[0]!.props.proof).toBeUndefined();
    // …and the model is still asked to cite, as before.
    expect(systemPrompt(create)).toContain('"sourceIndex": number');
    expect(info).toHaveBeenCalledWith(expect.stringContaining("[attribution] hooks: kept 0/1 — [1:model-zero]"));
    info.mockRestore();
  });
});

/**
 * The writer's instructions must agree with each other. The single-source header tells every hook to
 * remix ONE video; the pack rule used to ask for N "DISTINCT-mechanism" hooks at the same time. On a
 * single-source run the pack rule asks for N remixes of that one video instead.
 */
describe("hooks — the pack rule on a single-source run asks for remixes of the one video", () => {
  const calibrated = {
    id: "aud-1",
    user_id: "user-1",
    name: "Students",
    type: "target",
    platform: "tiktok",
    goal_label: "Grow",
    goal_intent: "grow",
    is_general: false,
    is_preset: false,
    persona_weights: { fyp: 0.4, niche: 0.4, loyalist: 0.15, cross_niche: 0.05 },
    personas: [
      { archetype: "lurker", repaint: "Watches quietly.", temperature: "cold", disposition: "scanner", share: 0.3 },
      { archetype: "saver", repaint: "Saves to try later.", temperature: "warm", disposition: "collector", share: 0.3 },
    ],
    profile: null,
    calibration: null,
    created_at: "2026-11-25T00:00:00Z",
    updated_at: "2026-11-25T00:00:00Z",
  } as never;

  it.each([
    { name: "general", audience: null },
    { name: "targeted", audience: calibrated },
  ])("$name: N remixes of the GROUNDING video, never N distinct mechanisms", async ({ audience }) => {
    await setGather(gathered());
    const create = await setQwen({ hooks: [hook(1, 0), hook(2, 0)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    await runHooksPipeline({ ask: "2 hooks", platform: "tiktok", profileRow: null, count: 2, audience });
    info.mockRestore();

    const system = systemPrompt(create);
    expect(system).toContain('exactly 2 STRONG objects');
    expect(system).toContain("REMIX of the ONE video in the GROUNDING block");
    expect(system).not.toContain("DISTINCT-mechanism");
    expect(system).not.toContain("sourceIndex");
  });

  it("the corpus shed by the assembler: the writer saw no video, so the plain pack rule stands", async () => {
    await setGather(gathered());
    const { assembleBundle } = await import("@/lib/kc/assembler");
    (assembleBundle as ReturnType<typeof vi.fn>).mockImplementationOnce(() => "PROFILE\n\nASK");
    const create = await setQwen({ hooks: [hook(1, 0)] });
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    await runHooksPipeline({ ask: "1 hook", platform: "tiktok", profileRow: null, count: 1 });

    const system = systemPrompt(create);
    expect(system).toContain("exactly 1 STRONG, DISTINCT-mechanism objects");
    expect(system).not.toContain("REMIX of the ONE video");
  });
});

/**
 * The cached system prompt (KC_HOOKS_SLICE, KC_IDEAS_SLICE) carries an INTRA-BATCH DIVERSITY RULE:
 * every item a different archetype, "structural, not optional". On a single-source run every item
 * remixes ONE video, so that rule and the remix contract cannot both hold. The system prompts stay
 * byte-stable (cached prefix); the output contract of a single-source run waives the rule instead,
 * and only there.
 */
describe("the diversity rule is waived in the output contract of a single-source run only", () => {
  const WAIVER = "INTRA-BATCH DIVERSITY RULE above does not apply on this run";
  const calibrated = {
    id: "aud-1",
    user_id: "user-1",
    name: "Students",
    type: "target",
    platform: "tiktok",
    goal_label: "Grow",
    goal_intent: "grow",
    is_general: false,
    is_preset: false,
    persona_weights: { fyp: 0.4, niche: 0.4, loyalist: 0.15, cross_niche: 0.05 },
    personas: [
      { archetype: "lurker", repaint: "Watches quietly.", temperature: "cold", disposition: "scanner", share: 0.3 },
      { archetype: "saver", repaint: "Saves to try later.", temperature: "warm", disposition: "collector", share: 0.3 },
    ],
    profile: null,
    calibration: null,
    created_at: "2026-11-25T00:00:00Z",
    updated_at: "2026-11-25T00:00:00Z",
  } as never;
  /** The output contract: what follows the cached KC prompt. The KC slice names the rule too. */
  const contractOf = (system: string) => system.slice(system.indexOf("OUTPUT FORMAT"));
  const modes = {
    single: gathered(),
    cite: gathered({ source: undefined }),
    plain: gathered({ corpus: undefined, examples: [], warrant: "none", grounded: false, source: undefined }),
  };
  const cases = (["single", "cite", "plain"] as const).flatMap((mode) =>
    [
      { mode, aud: "general", audience: null },
      { mode, aud: "targeted", audience: calibrated },
    ].map((c) => ({ ...c, waived: mode === "single" })),
  );

  it.each(cases)("hooks, $mode, $aud: waived=$waived", async ({ mode, audience, waived }) => {
    await setGather(modes[mode]);
    const create = await setQwen({ hooks: [hook(1, 0), hook(2, 0)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    await runHooksPipeline({ ask: "2 hooks", platform: "tiktok", profileRow: null, count: 2, audience });
    info.mockRestore();

    const system = systemPrompt(create);
    // The cached prefix is untouched: the slice still states the rule on every run.
    expect(system).toContain("**INTRA-BATCH DIVERSITY RULE (structural, not optional)**");
    if (waived) {
      expect(contractOf(system)).toContain(
        `${WAIVER}: every hook shares the one video's archetype and mechanism; vary the subject and angle, not the structure`,
      );
    } else {
      expect(system).not.toContain(WAIVER);
    }
  });

  it.each(cases)("ideas, $mode, $aud: waived=$waived", async ({ mode, audience, waived }) => {
    await setGather(modes[mode]);
    const create = await setQwen(ideasResponse(0));
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    await runIdeasPipeline({ ask: "ideas", platform: "tiktok", profileRow: null, audience });

    const system = systemPrompt(create);
    expect(system).toContain("**INTRA-BATCH DIVERSITY RULE (structural, not optional)**");
    if (waived) {
      expect(contractOf(system)).toContain(
        `${WAIVER}: every idea is a NEW subject told in the format of the ONE video in the GROUNDING block`,
      );
      // Still never asked to cite: the server attaches the run's source.
      expect(system).not.toContain("sourceIndex");
    } else {
      expect(system).not.toContain(WAIVER);
    }
  });

  it("ideas: the corpus shed by the assembler leaves the plain contract, with no waiver", async () => {
    await setGather(gathered());
    const { assembleBundle } = await import("@/lib/kc/assembler");
    (assembleBundle as ReturnType<typeof vi.fn>).mockImplementationOnce(() => "PROFILE\n\nASK");
    const create = await setQwen(ideasResponse(0));
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    await runIdeasPipeline({ ask: "ideas", platform: "tiktok", profileRow: null });

    expect(systemPrompt(create)).not.toContain(WAIVER);
  });
});

/**
 * A readout, never a gate: how many hooks on a run-source pack actually instantiate the source's
 * madlib. Every card carries the receipt either way; the count is what tells a reader whether the
 * writer remixed the video it was shown.
 */
describe("hooks — the attribution line counts the remixes", () => {
  it("counts the hook lines that instantiate the source's madlib", async () => {
    await setGather(gathered());
    await setQwen({
      hooks: [
        { ...hook(1, 0), hookLine: "I spent $12 on dorm snacks and regretted it." },
        { ...hook(2, 0), hookLine: "I spent a week on ramen and regretted it." },
        hook(3, 0),
      ],
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "3 hooks", platform: "tiktok", profileRow: null, count: 3 });
    const lines = info.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith("[attribution] hooks:"));
    info.mockRestore();

    // Readout only: every card still carries the run's source.
    expect(blocks.every((b) => b.props.proof?.teardownId === "td-1")).toBe(true);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("kept 3/3");
    expect(lines[0]).toContain("remix 2/3");
  });

  it("a source with no madlib says so instead of counting", async () => {
    await setGather(gathered({ source: { ...SOURCE, hookTemplate: null } }));
    await setQwen({ hooks: [hook(1, 0)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    await runHooksPipeline({ ask: "1 hook", platform: "tiktok", profileRow: null, count: 1 });
    const line = info.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[attribution] hooks:"));
    info.mockRestore();

    expect(line).toContain("remix n/a (no madlib)");
  });

  it("a run with no run source logs no remix count", async () => {
    await setGather(gathered({ source: undefined }));
    await setQwen({ hooks: [hook(1, 0)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    await runHooksPipeline({ ask: "1 hook", platform: "tiktok", profileRow: null, count: 1 });
    const line = info.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[attribution] hooks:"));
    info.mockRestore();

    expect(line).toBeDefined();
    expect(line).not.toContain("remix");
  });
});

const ideasResponse = (sourceIndex: number) => ({
  ideas: Array.from({ length: 4 }, (_, i) => ({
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
    sourceIndex,
  })),
});

const scriptResponse = (sourceIndex: number) => ({
  beats: [
    { label: "Hook", content: "Cortisol wrecks your mornings", timing: "0–3s", retentionMarker: "Stakes.", filming: "Close-up." },
    { label: "Setup", content: "Here is what changed.", timing: "3–15s", retentionMarker: "Loop." },
    { label: "Payoff", content: "It worked.", timing: "15–30s", retentionMarker: "Delivers." },
  ],
  openingBeatSeed: "Cortisol wrecks your mornings",
  personaStops: 8,
  stopQuote: "Go on.",
  sourceIndex,
});

describe("ideas — one source on every card", () => {
  it("every idea carries the run's source (no diversity cap on a shared source)", async () => {
    await setGather(gathered());
    const create = await setQwen(ideasResponse(0));
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { blocks } = await runIdeasPipeline({ ask: "ideas", platform: "tiktok", profileRow: null });
    expect(blocks).toHaveLength(4);
    expect(blocks.every((b) => b.props.proof?.teardownId === "td-1")).toBe(true);
    expect(systemPrompt(create)).not.toContain('"sourceIndex": number');
  });
});

describe("script — the run's source, whatever the opening says", () => {
  it("attaches the source even when the opening shares no words with its madlib", async () => {
    const gather = await setGather(gathered());
    const create = await setQwen(scriptResponse(0));
    const { runScriptPipeline } = await import("@/lib/tools/runners/script-runner");
    const { blocks } = await runScriptPipeline({ ask: "script", platform: "tiktok", profileRow: null, sourceId: "td-1" });
    expect(blocks[0]!.props.proof?.teardownId).toBe("td-1");
    expect(gather).toHaveBeenCalledWith(expect.objectContaining({ single: true, pinnedSourceId: "td-1" }));
    expect(systemPrompt(create)).not.toContain('"sourceIndex": number');
  });
});

describe("script — the attribution line counts whether the opening remixes the source", () => {
  it.each([
    { opening: "I spent $9 on a cortisol drink and regretted it.", readout: "remix 1/1" },
    { opening: "Cortisol wrecks your mornings", readout: "remix 0/1" },
  ])("$readout", async ({ opening, readout }) => {
    await setGather(gathered());
    const response = scriptResponse(0);
    await setQwen({ ...response, openingBeatSeed: opening, beats: [{ ...response.beats[0]!, content: opening }, ...response.beats.slice(1)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runScriptPipeline } = await import("@/lib/tools/runners/script-runner");
    const { blocks } = await runScriptPipeline({ ask: "script", platform: "tiktok", profileRow: null, sourceId: "td-1" });
    const line = info.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[attribution] script:"));
    info.mockRestore();

    // Readout only: the card carries the run's source either way.
    expect(blocks[0]!.props.proof?.teardownId).toBe("td-1");
    expect(line).toBe(`[attribution] script: run-source(td=td-1,@study.with.nia) · ${readout}`);
  });
});

/**
 * Degrade is honest; never fabricate a source. A bundle over its cap sheds the corpus first
 * (kc/assembler.ts step 4a), and the bundle then has no "Grounded examples" section at all: the
 * writer never saw the run's source, so no card may claim it. The model still is not asked to cite
 * (a single-source run never is), and a citation it volunteers anyway (sourceIndex 1) is dropped.
 */
describe("a source the assembler shed is never claimed", () => {
  async function shedCorpus() {
    const { assembleBundle } = await import("@/lib/kc/assembler");
    (assembleBundle as ReturnType<typeof vi.fn>).mockImplementationOnce(() => "PROFILE\n\nASK");
  }

  it("hooks: no card carries the source", async () => {
    await setGather(gathered());
    await shedCorpus();
    const create = await setQwen({ hooks: [hook(1, 1), hook(2, 1)] });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "2 hooks", platform: "tiktok", profileRow: null, count: 2, sourceId: "td-1" });
    info.mockRestore();

    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b.props.proof).toBeUndefined();
    expect(systemPrompt(create)).not.toContain("sourceIndex");
  });

  it("ideas: no card carries the source", async () => {
    await setGather(gathered());
    await shedCorpus();
    const create = await setQwen(ideasResponse(1));
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { blocks } = await runIdeasPipeline({ ask: "ideas", platform: "tiktok", profileRow: null });

    expect(blocks).toHaveLength(4);
    for (const b of blocks) expect(b.props.proof).toBeUndefined();
    expect(systemPrompt(create)).not.toContain("sourceIndex");
  });

  it("script: the card does not carry the source", async () => {
    await setGather(gathered());
    await shedCorpus();
    const create = await setQwen(scriptResponse(1));
    const { runScriptPipeline } = await import("@/lib/tools/runners/script-runner");
    const { blocks } = await runScriptPipeline({ ask: "script", platform: "tiktok", profileRow: null, sourceId: "td-1" });

    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.props.proof).toBeUndefined();
    expect(systemPrompt(create)).not.toContain("sourceIndex");
  });
});

/**
 * The `source` frame names the video the cards carry, so it is announced AFTER assembly, from the
 * same receipt the cards get — never at pick time, when the assembler may still shed the corpus and
 * leave cards with no receipt under a frame that promised one. The seam is not handed the callback.
 */
describe("the run's source is announced only when its cards carry it", () => {
  async function shedCorpus() {
    const { assembleBundle } = await import("@/lib/kc/assembler");
    (assembleBundle as ReturnType<typeof vi.fn>).mockImplementationOnce(() => "PROFILE\n\nASK");
  }
  const gatherArgs = (gather: ReturnType<typeof vi.fn>) => gather.mock.calls[0]![0] as Record<string, unknown>;
  /** Like the real seam: if a runner hands it `onSource`, it fires at PICK time (before assembly). */
  async function setGather(result: GatherCorpusResult) {
    const { gatherCorpusForRun } = await import("@/lib/grounding/gather-for-run");
    const { sourceProof } = await import("@/lib/tools/runners/build-proof");
    const gather = gatherCorpusForRun as ReturnType<typeof vi.fn>;
    gather.mockImplementation(async (args: { onSource?: (p: unknown) => void }) => {
      if (args.onSource && result.source) args.onSource(sourceProof(result.source));
      return result;
    });
    return gather;
  }

  it("hooks: once, with the cards' own receipt; the seam is not handed onSource", async () => {
    const gather = await setGather(gathered());
    await setQwen({ hooks: [hook(1, 0), hook(2, 0)] });
    const onSource = vi.fn();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "2 hooks", platform: "tiktok", profileRow: null, count: 2, sourceId: "td-1", onSource });
    info.mockRestore();

    expect(onSource).toHaveBeenCalledTimes(1);
    expect(onSource.mock.calls[0]![0]).toMatchObject({ teardownId: "td-1", handle: "study.with.nia" });
    expect(onSource.mock.calls[0]![0]).toEqual(blocks[0]!.props.proof);
    expect(gatherArgs(gather)).not.toHaveProperty("onSource");
  });

  it("hooks: not announced when the assembler shed the corpus", async () => {
    await setGather(gathered());
    await shedCorpus();
    await setQwen({ hooks: [hook(1, 0)] });
    const onSource = vi.fn();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "1 hook", platform: "tiktok", profileRow: null, count: 1, sourceId: "td-1", onSource });
    info.mockRestore();

    expect(blocks[0]!.props.proof).toBeUndefined();
    expect(onSource).not.toHaveBeenCalled();
  });

  it("hooks: a throwing onSource does not lose the run", async () => {
    await setGather(gathered());
    await setQwen({ hooks: [hook(1, 0)] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({
      ask: "1 hook",
      platform: "tiktok",
      profileRow: null,
      count: 1,
      onSource: () => {
        throw new Error("stream closed");
      },
    });
    info.mockRestore();

    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.props.proof?.teardownId).toBe("td-1");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("source emit failed (ignored): stream closed"));
    warn.mockRestore();
  });

  it("ideas: once, with the cards' own receipt; the seam is not handed onSource", async () => {
    const gather = await setGather(gathered());
    await setQwen(ideasResponse(0));
    const onSource = vi.fn();
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { blocks } = await runIdeasPipeline({ ask: "ideas", platform: "tiktok", profileRow: null, onSource });

    expect(onSource).toHaveBeenCalledTimes(1);
    expect(onSource.mock.calls[0]![0]).toMatchObject({ teardownId: "td-1", handle: "study.with.nia" });
    expect(onSource.mock.calls[0]![0]).toEqual(blocks[0]!.props.proof);
    expect(gatherArgs(gather)).not.toHaveProperty("onSource");
  });

  it("ideas: not announced when the assembler shed the corpus", async () => {
    await setGather(gathered());
    await shedCorpus();
    await setQwen(ideasResponse(0));
    const onSource = vi.fn();
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { blocks } = await runIdeasPipeline({ ask: "ideas", platform: "tiktok", profileRow: null, onSource });

    for (const b of blocks) expect(b.props.proof).toBeUndefined();
    expect(onSource).not.toHaveBeenCalled();
  });

  it("script: once, with the card's own receipt; the seam is not handed onSource", async () => {
    const gather = await setGather(gathered());
    await setQwen(scriptResponse(0));
    const onSource = vi.fn();
    const { runScriptPipeline } = await import("@/lib/tools/runners/script-runner");
    const { blocks } = await runScriptPipeline({ ask: "script", platform: "tiktok", profileRow: null, sourceId: "td-1", onSource });

    expect(onSource).toHaveBeenCalledTimes(1);
    expect(onSource.mock.calls[0]![0]).toMatchObject({ teardownId: "td-1", handle: "study.with.nia" });
    expect(onSource.mock.calls[0]![0]).toEqual(blocks[0]!.props.proof);
    expect(gatherArgs(gather)).not.toHaveProperty("onSource");
  });

  it("script: not announced when the assembler shed the corpus", async () => {
    await setGather(gathered());
    await shedCorpus();
    await setQwen(scriptResponse(0));
    const onSource = vi.fn();
    const { runScriptPipeline } = await import("@/lib/tools/runners/script-runner");
    const { blocks } = await runScriptPipeline({ ask: "script", platform: "tiktok", profileRow: null, sourceId: "td-1", onSource });

    expect(blocks[0]!.props.proof).toBeUndefined();
    expect(onSource).not.toHaveBeenCalled();
  });
});
