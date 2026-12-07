/**
 * runFold plays the audience several times at once and hands back one audience.
 *
 * The answers below are three real plays of one unchanged file (fixtures/stored-plays.ts): prod scored
 * them 7%, 81% and 80%. The model API is the one boundary these tests cannot run; the plays, their
 * combining, the adapters and the page's headline are the real code.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }));

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }));
vi.mock("openai", () => {
  const MockOpenAI = vi.fn(function (this: Record<string, unknown>) {
    this.chat = { completions: { create: mockCreate } };
  });
  return { default: MockOpenAI };
});

process.env.DASHSCOPE_API_KEY = "test-key";

import { runFold, foldPlays } from "../fold";
import type { FoldPlay } from "../fold-plays";
import type { FoldResponse } from "../fold-prompts";
import { assembleHeatmapPayload, DEFAULT_WEIGHTS } from "../weighted-aggregator";
import { audienceOf } from "@/lib/result/curve";
import { headlineOf } from "@/lib/result/headline";
import type { ResultRow } from "@/lib/result/types";
import {
  STORED_PLAY_LEFT_TOGETHER,
  STORED_PLAY_STAYED_A,
  STORED_PLAY_STAYED_B,
  STORED_SEGMENTS,
  STORED_SLOTS,
} from "./fixtures/stored-plays";

type CallParams = { seed: number; temperature: number };

const reply = (fold: FoldResponse) => ({
  choices: [{ message: { content: JSON.stringify(fold) } }],
  usage: { prompt_tokens: 1000, completion_tokens: 500 },
});

/** The model answers each play by its seed; a seed with no answer fails like a dropped connection. */
function answerBySeed(answers: Record<number, FoldResponse>) {
  mockCreate.mockImplementation(async (params: CallParams) => {
    const fold = answers[params.seed];
    if (!fold) throw new Error(`connection reset (seed ${params.seed})`);
    return reply(fold);
  });
}

const THREE_PLAYS: FoldPlay[] = [
  { seed: 7, temperature: 0 },
  { seed: 8, temperature: 0 },
  { seed: 9, temperature: 0 },
];

const run = (plays?: FoldPlay[], onStageEvent?: (e: unknown) => void) =>
  runFold(STORED_SLOTS, STORED_SEGMENTS, "hook", [], null, onStageEvent as never, undefined, plays);

/** "N% watched to the end" as the result page computes it from what runFold returned. */
function pageHeadline(outcome: Awaited<ReturnType<typeof runFold>>): number {
  const heatmap = assembleHeatmapPayload(outcome.pass2Results, STORED_SEGMENTS, DEFAULT_WEIGHTS, "default");
  const audience = audienceOf({ heatmap } as unknown as ResultRow);
  if (!audience) throw new Error("the page found no audience");
  return headlineOf(audience).value;
}

const seedsCalled = () => mockCreate.mock.calls.map(([params]) => (params as CallParams).seed).sort();

describe("runFold — several plays at once", () => {
  // A block body on purpose: vitest runs whatever a beforeEach RETURNS as its cleanup, and mockReset()
  // returns the mock, so the short form calls the model stub once more after every test, with no request.
  beforeEach(() => {
    mockCreate.mockReset();
  });

  it("plays the audience three times by default, with seeds 7, 8 and 9", async () => {
    answerBySeed({ 7: STORED_PLAY_STAYED_A, 8: STORED_PLAY_STAYED_A, 9: STORED_PLAY_STAYED_A });
    await run();
    expect(seedsCalled()).toEqual([7, 8, 9]);
    expect(foldPlays()).toEqual(THREE_PLAYS);
  });

  it("starts every play before any has answered", async () => {
    // Each call waits until all three have been made. Plays run one after another would hang here.
    const waiting: Array<() => void> = [];
    mockCreate.mockImplementation(
      (params: CallParams) =>
        new Promise((resolve) => {
          waiting.push(() => resolve(reply(STORED_PLAY_STAYED_A)));
          if (waiting.length === 3) waiting.forEach((release) => release());
          void params;
        }),
    );
    const outcome = await run(THREE_PLAYS);
    expect(outcome.fold_success).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(3);
  });

  it("scores the file 80% when one play of three has the heavy viewers leaving together", async () => {
    answerBySeed({ 7: STORED_PLAY_LEFT_TOGETHER, 8: STORED_PLAY_STAYED_A, 9: STORED_PLAY_STAYED_B });
    const outcome = await run(THREE_PLAYS);
    expect(outcome.fold_success).toBe(true);
    expect(pageHeadline(outcome)).toBe(80);
  });

  it("gives the same answer whichever play is the odd one", async () => {
    answerBySeed({ 7: STORED_PLAY_STAYED_B, 8: STORED_PLAY_STAYED_A, 9: STORED_PLAY_LEFT_TOGETHER });
    expect(pageHeadline(await run(THREE_PLAYS))).toBe(80);
  });

  it("keeps every play's own answer beside the combined one", async () => {
    answerBySeed({ 7: STORED_PLAY_LEFT_TOGETHER, 8: STORED_PLAY_STAYED_A, 9: STORED_PLAY_STAYED_B });
    const outcome = await run(THREE_PLAYS);
    expect(outcome.plays.map((p) => p.seed)).toEqual([7, 8, 9]);
    const left = (i: number, id: string) =>
      outcome.plays[i]!.fold!.personas.find((p) => p.persona_id === id)!.segment_reactions.some((r) => r.swipe_predicted);
    // The lurker left at 0:07 in the first stored play, before the final scene, and stayed in the others.
    expect(left(0, "fyp-2-lurker-general")).toBe(true);
    expect(left(1, "fyp-2-lurker-general")).toBe(false);
    expect(left(2, "fyp-2-lurker-general")).toBe(false);
  });

  it("still returns an audience when one play fails on both of its attempts", async () => {
    answerBySeed({ 7: STORED_PLAY_STAYED_A, 9: STORED_PLAY_STAYED_B }); // seed 8 never answers
    const outcome = await run(THREE_PLAYS);
    expect(outcome.fold_success).toBe(true);
    expect(outcome.personaSimResults).toHaveLength(10);
    expect(outcome.plays.map((p) => p.fold !== null)).toEqual([true, false, true]);
    expect(outcome.warnings.some((w) => w.includes("2 of 3 plays"))).toBe(true);
  });

  it("returns no audience when every play fails", async () => {
    answerBySeed({});
    const outcome = await run(THREE_PLAYS);
    expect(outcome.fold_success).toBe(false);
    expect(outcome.personaSimResults).toHaveLength(0);
    expect(outcome.pass2Results).toHaveLength(0);
  });

  it("adds up what every play cost", async () => {
    answerBySeed({ 7: STORED_PLAY_STAYED_A, 8: STORED_PLAY_STAYED_A, 9: STORED_PLAY_STAYED_A });
    const three = await run(THREE_PLAYS);
    mockCreate.mockReset();
    answerBySeed({ 7: STORED_PLAY_STAYED_A });
    const one = await run([{ seed: 7, temperature: 0 }]);
    expect(one.cost_cents).toBeGreaterThan(0);
    expect(three.cost_cents).toBeCloseTo(one.cost_cents * 3, 4);
  });

  it("with one play asked, makes the one call it made before: seed 7, temperature 0", async () => {
    answerBySeed({ 7: STORED_PLAY_LEFT_TOGETHER });
    const outcome = await run([{ seed: 7, temperature: 0 }]);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const [params] = mockCreate.mock.calls[0]! as [CallParams];
    expect(params.seed).toBe(7);
    expect(params.temperature).toBe(0);
    expect(outcome.plays).toHaveLength(1);
  });

  it("counts a viewer who swiped only in the final scene as watching to the end", async () => {
    // The stored play scored 7% with two heavy viewers leaving in its half-second final scene.
    answerBySeed({ 7: STORED_PLAY_LEFT_TOGETHER });
    const outcome = await run([{ seed: 7, temperature: 0 }]);
    expect(pageHeadline(outcome)).toBe(36);
    const saver = outcome.pass2Results.find((p) => p.persona_id === "fyp-4-saver-general")!;
    expect(saver.segment_reactions.some((r) => r.swipe_predicted)).toBe(false);
  });

  it("keeps each play as the rule left it, so the plays and the combined audience agree", async () => {
    answerBySeed({ 7: STORED_PLAY_LEFT_TOGETHER, 8: STORED_PLAY_LEFT_TOGETHER, 9: STORED_PLAY_LEFT_TOGETHER });
    const outcome = await run(THREE_PLAYS);
    for (const play of outcome.plays) {
      const saver = play.fold!.personas.find((p) => p.persona_id === "fyp-4-saver-general")!;
      expect(saver.segment_reactions.some((r) => r.swipe_predicted)).toBe(false);
    }
    expect(pageHeadline(outcome)).toBe(36);
  });

  it("sends each play its own temperature", async () => {
    answerBySeed({ 7: STORED_PLAY_STAYED_A, 8: STORED_PLAY_STAYED_A });
    await run([
      { seed: 7, temperature: 0 },
      { seed: 8, temperature: 0.7 },
    ]);
    const bySeed = Object.fromEntries(mockCreate.mock.calls.map(([p]) => [(p as CallParams).seed, (p as CallParams).temperature]));
    expect(bySeed).toEqual({ 7: 0, 8: 0.7 });
  });

  it("reports the audience step once, however many plays ran", async () => {
    answerBySeed({ 7: STORED_PLAY_STAYED_A, 8: STORED_PLAY_STAYED_A, 9: STORED_PLAY_STAYED_A });
    const events: Array<{ type?: string; stage?: string }> = [];
    await run(THREE_PLAYS, (e) => events.push(e as { type?: string; stage?: string }));
    const fold = events.filter((e) => e.stage === "wave_3_fold");
    expect(fold).toHaveLength(2);
  });
});
