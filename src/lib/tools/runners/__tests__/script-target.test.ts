/**
 * script-target.test.ts — a script is written for one named person ONLY when the caller names one.
 *
 * Per-persona targeting was measured as NOT transferring to scripts (script-runner.ts, SCRIPT_UNIT:
 * 6.7% against a 20% chance floor) and is documented as dormant: "an untargeted call is byte-identical
 * to before". It was not. `resolveSingleTarget(audience, undefined)` returns the audience's biggest
 * segment, so every script written for a calibrated audience was sent the assignment block and the
 * targeted contract, and its card could carry a "written for" line.
 *
 * Mocked: the model client and the library read (database, Apify). The runner, the assembler, the
 * target selection and the assignment text run as they are.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Audience } from "@/lib/audience/audience-types";
import type { GatherCorpusResult } from "@/lib/grounding/gather-for-run";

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
import { runScriptPipeline, type ScriptPipelineInput } from "@/lib/tools/runners/script-runner";

const UNGROUNDED: GatherCorpusResult = {
  corpus: undefined,
  examples: [],
  scrapeAvailable: false,
  warrant: "structural",
  grounded: false,
  adapted: false,
};

/** A calibrated audience: the biggest segment is the lurker (20%), then the saver (15%). */
const calibrated = {
  id: "aud-calibrated",
  user_id: "user-1",
  name: "Skincare Buyers",
  type: "target",
  platform: "tiktok",
  goal_label: "Drive sales",
  goal_intent: "sell",
  is_general: false,
  is_preset: false,
  persona_weights: { fyp: 0.4, niche: 0.4, loyalist: 0.15, cross_niche: 0.05 },
  personas: [
    { archetype: "lurker", repaint: "Passively consumes the spectacle.", temperature: "cold", disposition: "scanner", share: 0.2 },
    { archetype: "saver", repaint: "Saves to rewatch frame-by-frame.", temperature: "warm", disposition: "collector", share: 0.15 },
    { archetype: "loyalist", repaint: "Defends the creator against critics.", temperature: "hot", disposition: "connector", share: 0.1 },
  ],
  profile: null,
  calibration: null,
  created_at: "2026-06-19T00:00:00Z",
  updated_at: "2026-06-19T00:00:00Z",
} as unknown as Audience;
const general = { ...calibrated, id: "general", is_general: true, personas: [] } as unknown as Audience;

const ASSIGNMENT = "FOR ONE NAMED PERSON";

function scriptResponse(targetArchetype?: string) {
  return {
    beats: [
      { label: "Hook", content: "Your moisturiser is doing nothing.", timing: "0–3s", retentionMarker: "A flat claim first." },
      { label: "Payoff", content: "Here is the one step that matters.", timing: "3–15s", retentionMarker: "It delivers." },
    ],
    openingBeatSeed: "Your moisturiser is doing nothing.",
    personaStops: 8,
    stopQuote: "Wait, what?",
    ...(targetArchetype ? { targetArchetype } : {}),
  };
}

const create = vi.fn();
/** One run: what the model was sent (system + user) and what came back. */
async function run(input: Partial<ScriptPipelineInput>, modelNames?: string) {
  create.mockReset().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(scriptResponse(modelNames)) } }] });
  const result = await runScriptPipeline({ ask: "a script about moisturiser", platform: "tiktok", profileRow: null, ...input });
  expect(create).toHaveBeenCalledTimes(1);
  const messages = (create.mock.calls[0]![0] as { messages: { content: string }[] }).messages;
  return { ...result, system: messages[0]!.content, user: messages[1]!.content };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getQwenClient).mockReturnValue({ chat: { completions: { create } } } as never);
  vi.mocked(gatherCorpusForRun).mockResolvedValue(UNGROUNDED);
});

describe("runScriptPipeline — a named reader only when the caller names one", () => {
  it("calibrated audience, no targetArchetype: the untargeted prompt, and no reader on the card", async () => {
    // The model names the biggest segment anyway: nobody was assigned, so the card must not take it.
    const untargeted = await run({ audience: calibrated }, "lurker");

    expect(untargeted.system).not.toContain("targetArchetype");
    expect(untargeted.user).not.toContain(ASSIGNMENT);
    expect(untargeted.user).not.toContain("[lurker]");
    expect(untargeted.user).not.toContain("Passively consumes the spectacle.");
    expect(untargeted.blocks).toHaveLength(1);
    expect(untargeted.blocks[0]!.props.target).toBeUndefined();
    expect(untargeted.warnings.join(" ")).not.toMatch(/target/i);
    // The audience line (not the per-person assignment) still steers the script.
    expect(untargeted.user).toContain("Write for this audience");

    // The same contract a run with no audience of its own sends: the untargeted one, byte for byte.
    const plain = await run({ audience: general });
    expect(untargeted.system).toBe(plain.system);
  });

  it("with a targetArchetype this audience has: the assignment, the targeted contract and the reader on the card", async () => {
    const targeted = await run({ audience: calibrated, targetArchetype: "saver" }, "saver");

    expect(targeted.system).toContain('"targetArchetype"');
    expect(targeted.user).toContain("WRITE THIS SCRIPT FOR ONE NAMED PERSON");
    expect(targeted.user).toContain("[saver] Saves to rewatch frame-by-frame. (15% of the audience)");
    expect(targeted.user).not.toContain("[lurker]");
    expect(targeted.blocks[0]!.props.target).toMatchObject({ archetype: "saver", share: 0.15, verdict: null, quote: null });
  });

  it("with a targetArchetype this audience cannot bind: nobody is named, and the run says so", async () => {
    const unbound = await run({ audience: calibrated, targetArchetype: "tough_crowd" }, "tough_crowd");

    expect(unbound.system).not.toContain("targetArchetype");
    expect(unbound.user).not.toContain(ASSIGNMENT);
    expect(unbound.blocks[0]!.props.target).toBeUndefined();
    expect(unbound.warnings.some((w) => w.includes('asked to target "tough_crowd"'))).toBe(true);
  });
});
