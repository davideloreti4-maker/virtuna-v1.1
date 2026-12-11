/**
 * ideas-topic.test.ts: what the ideas writer is told the subject is, and what the card carries.
 *
 * Mocked: the model client and the library read (database, Apify). The runner, the assembler, the
 * role map and the creator steer run as they are, so the assertions read the prompt the writer
 * really receives and the cards the runner really builds.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GatherCorpusResult } from "@/lib/grounding/gather-for-run";

vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
}));

vi.mock("@/lib/grounding/gather-for-run", () => ({
  gatherCorpusForRun: vi.fn(),
}));

import { getQwenClient } from "@/lib/engine/qwen/client";
import { gatherCorpusForRun } from "@/lib/grounding/gather-for-run";
import { assembleBundle } from "@/lib/kc/assembler";
import type { ProfileRow } from "@/lib/kc/profile-role-map";
import { runIdeasPipeline } from "@/lib/tools/runners/ideas-runner";

const UNGROUNDED: GatherCorpusResult = {
  corpus: undefined,
  examples: [],
  scrapeAvailable: false,
  warrant: "none",
  grounded: false,
  adapted: false,
};

const EM = "—";
const EN = "–";
const DASH = /[–—]/;

/** Model output with em and en dashes in every text field the card renders. */
const DASHED = {
  ideas: Array.from({ length: 4 }, (_, i) => ({
    title: `Rent day ${EM} the sourdough math ${i + 1}`,
    angle: `Most stalls price by feel ${EM} this one prices by the gram.`,
    mechanism: `A named cost lands first ${EM} the fix comes after, so you stay.`,
    seedHook: `I charged ${3 + i}${EN}5 dollars a loaf ${EM} and lost money on every one.`,
    needsTake: false,
    topic: `Loaf pricing ${EN} market stalls`,
    take: `Price the hour, not the flour ${EM} the flour is cheap.`,
    format: `Talking head ${EM} flour on the counter`,
    personaStops: 7,
    stopQuote: `Wait ${EM} how much?`,
  })),
};

// An invented creator set up for one niche, and a calibrated audience for the same account whose setup (the
// creator_persona steer) and people describe that niche too. Nothing here comes from a real account.
const NICHE = "home espresso gear";
const PROFILE: ProfileRow = { niche: NICHE, target_audience: { age_range: "25-40" }, primary_goal: "grow followers" };
const SETUP = "Side-by-side tests of grinders and espresso machines under 500 dollars";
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
    { archetype: "lurker", repaint: "Watches the shot pour, skips the talk.", temperature: "cold", disposition: "scanner", share: 0.4 },
    { archetype: "niche_deep_buyer", repaint: "Owns two grinders and wants a third.", temperature: "hot", disposition: "converter", share: 0.3 },
    { archetype: "loyalist", repaint: "Copies every recipe card.", temperature: "hot", disposition: "connector", share: 0.2 },
    { archetype: "cross_niche_curiosity", repaint: "Here for the latte art.", temperature: "cold", disposition: "scanner", share: 0.1 },
  ],
  profile: null,
  creator_persona: {
    content_description: SETUP,
    context: "Voice: calm, precise. Formats: overhead pours with captions.",
    writing_style_sample: "",
    format_signature: "Overhead pour, slow motion",
  },
  calibration: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
} as never;

/** Four plain ideas, no dashes: the topic tests read the prompt, not the cards. */
const PLAIN = {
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

/** The fenced "Per-request overrides" section of the writer's user message, or null when there is none. */
function overridesOf(userMessage: string): string | null {
  return userMessage.match(/Per-request overrides:\n<<<USER_CONTENT>>>\n([\s\S]*?)\n<<<END_USER_CONTENT>>>/)?.[1] ?? null;
}

describe("ideas runner: the asked subject wins over the account's own", () => {
  const create = vi.fn();
  const userMessage = () => (create.mock.calls[0]![0] as { messages: { content: string }[] }).messages[1]!.content;

  beforeEach(() => {
    vi.clearAllMocks();
    create.mockReset().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(PLAIN) } }] });
    vi.mocked(getQwenClient).mockReturnValue({ chat: { completions: { create } } } as never);
    vi.mocked(gatherCorpusForRun).mockResolvedValue(UNGROUNDED);
  });

  it("a topic far from the niche reaches the writer as the subject, ahead of the setup and the people, and the niche is not the subject", async () => {
    await runIdeasPipeline({ ask: "my bakery", platform: "tiktok", profileRow: PROFILE, audience: AUDIENCE });

    const msg = userMessage();
    expect(msg).toContain("Creator ask:\n<<<USER_CONTENT>>>\nmy bakery\n<<<END_USER_CONTENT>>>");
    const overrides = overridesOf(msg)!;
    const [first] = overrides.split("\n");
    // The first word the writer reads in the overrides is the rule: the ask names the subject, the account does not.
    expect(first).toMatch(/^The subject is the creator ask\. Every idea is about what the ask names/);
    expect(first).toContain("never the subject");
    // The niche, the setup and the people are still there, AFTER the rule, to shape voice, audience and format.
    expect(msg).toContain(`Niche: ${NICHE}`);
    expect(overrides.indexOf(SETUP)).toBeGreaterThan(overrides.indexOf(first!));
    expect(overrides.indexOf("WRITE FOR ONE NAMED PERSON")).toBeGreaterThan(overrides.indexOf(first!));
  });

  it("without an audience the rule is the whole overrides block", async () => {
    await runIdeasPipeline({ ask: "dog training", platform: "tiktok", profileRow: PROFILE, audience: null });

    expect(overridesOf(userMessage())).toMatch(/^The subject is the creator ask\.[^\n]*never the subject[^\n]*$/);
  });

  it.each([
    ["no ask at all", ""],
    ["the niche itself (the Topic panel's niche option)", "Home Espresso Gear"],
    ["the account pointing at itself", "my account"],
  ])("no subject in the ask (%s): the niche stays the subject and the prompt is exactly today's", async (_, ask) => {
    await runIdeasPipeline({ ask, platform: "tiktok", profileRow: PROFILE, audience: null });

    // Today's bundle for the same inputs: no overrides at all on a null audience.
    const today = assembleBundle({ ask: ask || "Generate ideas from my profile", platform: "tiktok", mode: "idea" }, PROFILE);
    expect(userMessage()).toBe(today);
    expect(userMessage()).toContain(`Niche: ${NICHE}`);
  });

  it("no subject in the ask with a setup: the overrides carry the setup and the people only, as today", async () => {
    await runIdeasPipeline({ ask: "", platform: "tiktok", profileRow: PROFILE, audience: AUDIENCE });

    const overrides = overridesOf(userMessage())!;
    expect(overrides).not.toContain("The subject is the creator ask");
    expect(overrides.startsWith(`Creator — ${SETUP}`)).toBe(true);
  });

  it("a rewrite of the cards on screen gets no subject rule: the cards are the subject there", async () => {
    await runIdeasPipeline({ ask: "sharper angles", platform: "tiktok", profileRow: PROFILE, audience: null, cards: ["One", "Two"] });

    expect(userMessage()).not.toContain("The subject is the creator ask");
  });
});

describe("ideas runner: card text", () => {
  const create = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    create.mockReset().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(DASHED) } }] });
    vi.mocked(getQwenClient).mockReturnValue({ chat: { completions: { create } } } as never);
    vi.mocked(gatherCorpusForRun).mockResolvedValue(UNGROUNDED);
  });

  it("no em or en dash reaches any text field of an idea card, the runner's own fit line included", async () => {
    // No profile: the fit line is the cold-start line, which carries an em dash of its own.
    const { blocks } = await runIdeasPipeline({ ask: "my bakery", platform: "tiktok", profileRow: null });

    expect(blocks).toHaveLength(4);
    for (const block of blocks) {
      const p = block.props;
      for (const field of [p.title, p.angle, p.whyItFits, p.mechanism, p.seedHook, p.topic, p.take, p.format, p.scrollQuote]) {
        expect(field).not.toMatch(DASH);
      }
    }
    // The words survive; only the dash goes (a range becomes "to", a clause dash a stop or a comma).
    expect(blocks[0]!.props.seedHook).toContain("dollars a loaf");
    expect(blocks[0]!.props.seedHook).toMatch(/\d to 5 dollars/);
    expect(blocks[0]!.props.title).toContain("sourdough math");
  });
});
