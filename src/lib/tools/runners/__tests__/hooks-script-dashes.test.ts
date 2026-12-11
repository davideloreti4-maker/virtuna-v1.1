/**
 * hooks-script-dashes.test.ts: hook cards and script cards carry no em or en dash in the text the
 * creator reads, and the data fields and the line matches that read those cards keep working.
 *
 * Mocked: the model client and the grounding seam (database, Apify). The runners, the assembler, the
 * persona targeting, the receipt builder and the anchor-source lookup run as they are.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GatherCorpusResult } from "@/lib/grounding/gather-for-run";
import type { RetrievedExample } from "@/lib/grounding/types";

vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
}));

vi.mock("@/lib/grounding/gather-for-run", () => ({
  gatherCorpusForRun: vi.fn(),
}));

import { getQwenClient } from "@/lib/engine/qwen/client";
import { gatherCorpusForRun } from "@/lib/grounding/gather-for-run";
import { sourceIdForAnchor } from "@/lib/grounding/anchor-source";
import { selectPersonaTargets } from "@/lib/audience/select-persona-targets";
import { timingEnd, timingStart } from "@/lib/thread-next/beat-timing";
import { sourceProof } from "@/lib/tools/runners/build-proof";
import { runHooksPipeline } from "@/lib/tools/runners/hooks-runner";
import { runScriptPipeline } from "@/lib/tools/runners/script-runner";

const EM = "—";
const EN = "–";
const DASH = /[–—]/;

// An invented proven video. Its receipt quotes the video's own words, dash included: a receipt is data.
const SOURCE: RetrievedExample = {
  teardownId: "td-invented-1",
  handle: "pedal.notes",
  videoUrl: "https://www.tiktok.com/@pedal.notes/video/7300000000000000009",
  coverUrl: "https://cdn.example/cover.jpg",
  platform: "tiktok",
  multiplier: 9,
  views: 1_200_000,
  baselineLabel: "vs followers",
  fitLabel: "adjacent",
  hookArchetype: "confession",
  format: "talking-head",
  visualSetting: "street",
  editingStyle: "fast-cut",
  hookTechniques: [],
  niche: "cycling",
  similarity: 0.7,
  spokenHook: `I rode to work for a year ${EM} here is what it cost me.`,
  hookTemplate: "I rode to [place] for a year, here is what it cost me.",
  template: null,
  idea: null,
  whyItWorks: null,
  sourcePool: "scraped",
  trustWeight: 1,
  fromPersonal: false,
};
const CORPUS = "GROUNDING — ONE real short-form video, torn down.\n\n1. MADLIB: I rode to [place] for a year, here is what it cost me.";
const GROUNDED: GatherCorpusResult = {
  corpus: CORPUS,
  examples: [SOURCE],
  scrapeAvailable: false,
  warrant: "structural",
  grounded: true,
  adapted: false,
  source: SOURCE,
};

// An invented calibrated audience. One person carries the creator's own name for them, with a dash: that
// name is the creator's words, snapshotted on the card as data, never rewritten.
const CREATOR_LABEL = `Night${EN}shift riders`;
const AUDIENCE = {
  id: "aud-invented",
  user_id: "user-invented",
  name: "Main account",
  type: "personal",
  mode: "socials",
  platform: "tiktok",
  goal_label: "Grow",
  goal_intent: "grow",
  is_general: false,
  is_preset: false,
  persona_weights: { fyp: 0.5, niche: 0.3, loyalist: 0.15, cross_niche: 0.05 },
  personas: [
    { archetype: "lurker", repaint: "Watches the ride, skips the talk.", temperature: "cold", disposition: "scanner", share: 0.4, label: CREATOR_LABEL },
    { archetype: "niche_deep_buyer", repaint: "Owns two bikes and wants a third.", temperature: "hot", disposition: "converter", share: 0.3 },
    { archetype: "loyalist", repaint: "Copies every route.", temperature: "hot", disposition: "connector", share: 0.2 },
    { archetype: "cross_niche_curiosity", repaint: "Here for the city shots.", temperature: "cold", disposition: "scanner", share: 0.1 },
  ],
  profile: null,
  creator_persona: null,
  calibration: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
} as never;

function mockModel(...responses: unknown[]) {
  const create = vi.fn();
  for (const r of responses) create.mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify(r) } }] });
  vi.mocked(getQwenClient).mockReturnValue({ chat: { completions: { create } } } as never);
  return create;
}

/** Hook writer output with em and en dashes in every text field the card renders. */
function dashedHooks(archetypes: string[]) {
  return {
    hooks: archetypes.map((targetArchetype, i) => ({
      hookLine: `I rode 12${EN}15 km a day ${EM} and my knees paid for it ${i + 1}`,
      mechanism: `A cost lands first ${EM} the fix comes later, so you stay.`,
      why: `It names the pain ${EM} so you wait for the fix.`,
      seedHook: `My knees quit before I did ${EM} here is why ${i + 1}.`,
      channel: "spoken",
      needsTake: false,
      personaStops: 8 - i,
      stopQuote: `Wait ${EM} 15 km?`,
      visualHook: { technique: `cold open ${EM} on-screen text`, onScreen: `The odometer at 0 ${EM} then 15 km` },
      targetArchetype,
    })),
  };
}

/** Script writer output with em and en dashes in every text field the card renders. */
function dashedScript(opening: string) {
  return {
    beats: [
      { label: `Hook ${EM} cold open`, content: opening, timing: `0${EN}3s`, retentionMarker: `The cost lands first ${EM} you wait for why.`, filming: `Close-up ${EM} handheld` },
      { label: "Setup", content: `Twelve${EN}fifteen km, every day ${EM} rain or not.`, timing: `3${EN}15s`, retentionMarker: "An open loop.", filming: `Wide ${EM} the route` },
      { label: "Turn", content: "Then the knee went.", timing: `15s ${EN} 22s`, retentionMarker: `A turn ${EM} the price shows.` },
      { label: "Payoff", content: "Here is the fix.", timing: `0:22${EM}0:28`, retentionMarker: "It pays off." },
      { label: "CTA", content: "Save this for your next ride.", timing: `28s${EM}30s`, retentionMarker: "One ask." },
    ],
    openingBeatSeed: opening,
    personaStops: 7,
    stopQuote: `Okay ${EM} what did it cost?`,
    topic: `Bike commuting ${EN} the knee cost`,
    format: `Talking head ${EM} street b-roll`,
    production: {
      shots: `Close-up, then wide ${EM} the route`,
      onScreenText: `"The daily ride" ${EM} 12${EN}15 km`,
      setup: `Phone on the bars ${EM} daylight`,
      edit: `Fast cuts ${EM} no music`,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("hook cards: no em or en dash in the text the creator reads", () => {
  it("every text field is plain; ids, receipts, the target, numbers and the channel are untouched", async () => {
    const archetypes = selectPersonaTargets(AUDIENCE, 3).map((t) => t.archetype);
    expect(archetypes).toHaveLength(3);
    vi.mocked(gatherCorpusForRun).mockResolvedValue(GROUNDED);
    mockModel(dashedHooks(archetypes));

    const { blocks } = await runHooksPipeline({
      ask: "3 hooks about riding to work",
      platform: "tiktok",
      profileRow: null,
      audience: AUDIENCE,
      count: 3,
    });

    expect(blocks).toHaveLength(3);
    for (const [i, block] of blocks.entries()) {
      const p = block.props;
      for (const field of [p.hookLine, p.mechanism, p.why, p.seedHook, p.scrollQuote, p.visualHook?.technique, p.visualHook?.onScreen]) {
        expect(field).toBeTypeOf("string");
        expect(field).not.toMatch(DASH);
      }
      // Data: the rank, the projection numbers, the channel, the receipt and the target come through as they were.
      expect(p.rank).toBe(i + 1);
      expect(p.fraction).toBe(`${8 - i}/10 stop`);
      expect(p.channel).toBe("spoken");
      expect(p.provenance).toBe("projected");
      expect(p.grounded).toBe(true);
      expect(p.proof).toEqual(sourceProof(SOURCE));
      expect(p.proof?.spokenHook).toBe(SOURCE.spokenHook);
      expect(p.target?.archetype).toBe(archetypes[i]);
      expect(p.audienceArchetype).toBe(archetypes[i]);
    }
    // The creator's own name for a person is their words: kept as they wrote it.
    expect(blocks.find((b) => b.props.target?.archetype === "lurker")?.props.target?.label).toBe(CREATOR_LABEL);
    // The words survive; only the dash goes (a range becomes "to").
    expect(blocks[0]!.props.hookLine).toContain("12 to 15 km a day");
    expect(blocks[0]!.props.hookLine).toContain("my knees paid for it 1");
  });

  it("a later run carrying a card's line still finds that card's video (the anchor-source lookup)", async () => {
    vi.mocked(gatherCorpusForRun).mockResolvedValue(GROUNDED);
    mockModel(dashedHooks(["", ""]));

    const { blocks } = await runHooksPipeline({ ask: "2 hooks", platform: "tiktok", profileRow: null, count: 2 });
    const thread = [{ role: "assistant", blocks }];

    // The client carries the line the card shows, and the thread stores the same card.
    for (const block of blocks) {
      expect(sourceIdForAnchor(thread, block.props.hookLine)).toBe(SOURCE.teardownId);
    }
  });
});

describe("script cards: no em or en dash in the text the creator reads", () => {
  const OPENING = `I rode to work for a year ${EM} and my knees paid for it.`;

  it("every text field is plain, the opening seed is still the first beat, and the data fields are untouched", async () => {
    vi.mocked(gatherCorpusForRun).mockResolvedValue(GROUNDED);
    mockModel(dashedScript(OPENING));

    const { blocks } = await runScriptPipeline({ ask: "a script about riding to work", platform: "tiktok", profileRow: null });

    expect(blocks).toHaveLength(1);
    const p = blocks[0]!.props;
    const production = p.production!;
    const text = [
      p.openingBeatSeed,
      p.scrollQuote,
      p.topic,
      p.format,
      production.shots,
      production.onScreenText,
      production.setup,
      production.edit,
      ...p.beats.flatMap((b) => [b.label, b.content, b.timing, b.retentionMarker, b.filming ?? ""]),
    ];
    for (const field of text) {
      expect(field).toBeTypeOf("string");
      expect(field).not.toMatch(DASH);
    }
    // The opening seed is the first beat's words, after the pass as before it.
    expect(p.openingBeatSeed).toBe(p.beats[0]!.content);
    expect(p.openingBeatSeed).toContain("I rode to work for a year");
    // A beat with no filming cue still has none: the card's shape is unchanged.
    expect(p.beats.map((b) => "filming" in b)).toEqual([true, true, false, false, false]);
    // Data.
    expect(p.fraction).toBe("7/10 stop");
    expect(p.band).toBe("Strong");
    expect(p.provenance).toBe("projected");
    expect(p.grounded).toBe(true);
    expect(p.proof).toEqual(sourceProof(SOURCE));
  });

  it("each timing reads as a plain range with a hyphen, and the new look still reads its start and end", async () => {
    vi.mocked(gatherCorpusForRun).mockResolvedValue(GROUNDED);
    mockModel(dashedScript(OPENING));

    const { blocks } = await runScriptPipeline({ ask: "a script about riding to work", platform: "tiktok", profileRow: null });

    const timings = blocks[0]!.props.beats.map((b) => b.timing);
    expect(timings).toEqual(["0-3s", "3-15s", "15s-22s", "0:22-0:28", "28s-30s"]);
    expect(timings.map((t) => [timingStart(t), timingEnd(t)])).toEqual([
      [0, 3],
      [3, 15],
      [15, 22],
      [22, 28],
      [28, 30],
    ]);
  });

  it("a hook card's plain line, carried as the script's anchor, still passes the anchor check on the writer's dashed opening", async () => {
    vi.mocked(gatherCorpusForRun).mockResolvedValue(GROUNDED);
    mockModel(dashedHooks([""]));
    const { blocks: hooks } = await runHooksPipeline({ ask: "1 hook", platform: "tiktok", profileRow: null, count: 1 });
    const anchor = hooks[0]!.props.hookLine;
    expect(anchor).not.toMatch(DASH);

    const create = mockModel(dashedScript(`I rode 12${EN}15 km a day ${EM} and my knees paid for it.`));
    const { blocks, warnings } = await runScriptPipeline({ ask: "", anchor, platform: "tiktok", profileRow: null });

    // One writer call: no anchor retry, no "may not follow the hook" warning.
    expect(create).toHaveBeenCalledTimes(1);
    expect(warnings.join(" ")).not.toContain("may not follow the hook");
    expect(blocks[0]!.props.openingBeatSeed).toBe("I rode 12 to 15 km a day. And my knees paid for it.");
  });
});
