/**
 * creator-niche.test.ts — the niche a creator typed at /start reaches the writers.
 *
 * /start writes `creator_profiles.niche` and never `niche_primary` (`src/lib/onboarding/start-profile.ts`).
 * The three writers read `niche_primary` alone: for the "Niche:" line of the prompt (through the
 * assembler) and for the library read (`gatherCorpusForRun`: the search words when the ask is empty,
 * and the creator's niche handed to the briefer). A new creator's own answer reached neither.
 *
 * Mocked: the model client and the library read (database, Apify). The runners, the assembler and
 * the role map run as they are.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GatherCorpusInput, GatherCorpusResult } from "@/lib/grounding/gather-for-run";
import type { ProfileRow } from "@/lib/kc/profile-role-map";

vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen3.7-plus",
  QWEN_FAST_MODEL: "qwen3.6-flash",
}));

vi.mock("@/lib/grounding/gather-for-run", () => ({
  gatherCorpusForRun: vi.fn(),
}));

import { getQwenClient } from "@/lib/engine/qwen/client";
import { gatherCorpusForRun } from "@/lib/grounding/gather-for-run";
import { runHooksPipeline } from "@/lib/tools/runners/hooks-runner";
import { runIdeasPipeline } from "@/lib/tools/runners/ideas-runner";
import { runScriptPipeline } from "@/lib/tools/runners/script-runner";

const TYPED = "budget meals for students";

const UNGROUNDED: GatherCorpusResult = {
  corpus: undefined,
  examples: [],
  scrapeAvailable: false,
  warrant: "structural",
  grounded: false,
  adapted: false,
};

const HOOKS = {
  hooks: Array.from({ length: 5 }, (_, i) => ({
    hookLine: `Hook line ${i + 1}`,
    mechanism: `Why hook ${i + 1} stops the scroll`,
    seedHook: `Seed ${i + 1}`,
    channel: null,
    needsTake: false,
    personaStops: 8,
    stopQuote: "Okay, go on.",
  })),
};
const IDEAS = {
  ideas: Array.from({ length: 4 }, (_, i) => ({
    title: `Idea ${i + 1}`,
    angle: `Angle ${i + 1}`,
    mechanism: `Why idea ${i + 1} travels`,
    seedHook: `Seed ${i + 1}`,
    needsTake: false,
    topic: `Topic ${i + 1}`,
    take: `Take ${i + 1}`,
    format: null,
    personaStops: 8,
    stopQuote: "I'd watch that.",
  })),
};
const SCRIPT = {
  beats: [
    { label: "Hook", content: "Three euros fed me for two days.", timing: "0–3s", retentionMarker: "A number first." },
    { label: "Payoff", content: "Here is the shopping list.", timing: "3–15s", retentionMarker: "It delivers." },
  ],
  openingBeatSeed: "Three euros fed me for two days.",
  personaStops: 8,
  stopQuote: "Show me the list.",
};

const WRITERS = [
  { name: "hooks", response: HOOKS, run: (profileRow: ProfileRow | null) => runHooksPipeline({ ask: "", platform: "tiktok", profileRow }) },
  { name: "ideas", response: IDEAS, run: (profileRow: ProfileRow | null) => runIdeasPipeline({ ask: "", platform: "tiktok", profileRow }) },
  { name: "script", response: SCRIPT, run: (profileRow: ProfileRow | null) => runScriptPipeline({ ask: "", platform: "tiktok", profileRow }) },
] as const;

describe.each(WRITERS)("$name: the creator's niche", ({ response, run }) => {
  const create = vi.fn();
  const gatherInput = () => vi.mocked(gatherCorpusForRun).mock.calls[0]![0] as GatherCorpusInput;
  const userMessage = () => (create.mock.calls[0]![0] as { messages: { content: string }[] }).messages[1]!.content;

  beforeEach(() => {
    vi.clearAllMocks();
    create.mockReset().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(response) } }] });
    vi.mocked(getQwenClient).mockReturnValue({ chat: { completions: { create } } } as never);
    vi.mocked(gatherCorpusForRun).mockResolvedValue(UNGROUNDED);
  });

  it("a creator who only typed a niche at /start: the prompt has their Niche line and the library read gets their niche", async () => {
    await run({ niche: TYPED });

    expect(userMessage()).toContain(`Niche: ${TYPED}`);
    expect(userMessage()).not.toContain("Creator profile: thin");
    expect(gatherInput().niche).toBe(TYPED);
    expect(gatherInput().queryCandidates.at(-1)).toBe(TYPED);
  });

  it("a creator with niche_primary: everything reads it, exactly as before", async () => {
    await run({ niche_primary: "fitness", niche: TYPED });

    expect(userMessage()).toContain("Niche: fitness");
    expect(userMessage()).not.toContain(TYPED);
    expect(gatherInput().niche).toBe("fitness");
    expect(gatherInput().queryCandidates.at(-1)).toBe("fitness");
  });

  it("no profile: no niche anywhere", async () => {
    await run(null);

    expect(userMessage()).not.toContain("Niche:");
    expect(gatherInput().niche).toBeNull();
    expect(gatherInput().queryCandidates.at(-1) ?? null).toBeNull();
  });
});
