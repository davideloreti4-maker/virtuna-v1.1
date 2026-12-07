/**
 * Each fold viewer also answers for a GROUP of 100 people like them (engine 3.29.0, 2026-12-07):
 * how many still watch at 1 s, at 2 s and at the end of every segment, and what the 100 do as counts.
 *
 * These tests run the real coercion, check, combining and heatmap code on hand-written answers. The
 * rule they hold: a group answer is kept as the model gave it or not at all; nothing is filled in.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }));

import { combineFoldPlays } from "../fold-plays";
import { adaptFoldToPass2Results, groupAnswerChecked } from "../fold";
import {
  STABLE_FOLD_SYSTEM_PROMPT,
  buildFoldUserContent,
  coerceFoldResponse,
  FoldResponseSchema,
  type FoldResponse,
} from "../fold-prompts";
import type { PersonaSlot } from "../persona-registry";
import { assembleHeatmapPayload, DEFAULT_WEIGHTS } from "../weighted-aggregator";
import type { SegmentGrid } from "../../types";

const SEGMENTS = [
  { idx: 0, t_start: 0, t_end: 3, is_hook_zone: true, visual_event: "hook", audio_event: "" },
  { idx: 1, t_start: 3, t_end: 8, is_hook_zone: false, visual_event: "middle", audio_event: "" },
] as unknown as SegmentGrid[];

const SLOTS = [
  { persona_id: "fyp-1-tough_crowd-general", archetype: "tough_crowd", slot_type: "fyp", niche: "general" },
  { persona_id: "loyalist-1-loyalist-general", archetype: "loyalist", slot_type: "loyalist", niche: "general" },
] as unknown as PersonaSlot[];

type Viewer = FoldResponse["personas"][number];

const viewer = (id: string, archetype: string, extra: Partial<Viewer> = {}): Viewer => ({
  archetype,
  persona_id: id,
  watch_through_pct: 50,
  share_intent: 10,
  comment_intent: 10,
  save_intent: 10,
  rewatch_intent: 0,
  scroll_past_second: 0,
  segment_reactions: [
    { attention: 0.8, swipe_predicted: false },
    { attention: 0.6, swipe_predicted: false },
  ],
  ...extra,
});

describe("the prompt asks for the group", () => {
  it("describes the group of 100 and the counts in the system prompt", () => {
    expect(STABLE_FOLD_SYSTEM_PROMPT).toContain("GROUP of 100 people");
    expect(STABLE_FOLD_SYSTEM_PROMPT).toContain('"still_watching_early"');
    expect(STABLE_FOLD_SYSTEM_PROMPT).toContain('"per_100"');
    // Wording only: the prompt gives the shape of a feed, never a share to aim at.
    expect(STABLE_FOLD_SYSTEM_PROMPT).toContain("most people decide\nin the first one or two seconds");
  });

  it("asks for one still_watching number per segment, by the grid's own count", () => {
    const [text] = buildFoldUserContent(SLOTS, SEGMENTS, "words", []);
    expect(text?.type === "text" && text.text).toContain('its "still_watching" array exactly 2 numbers');
  });
});

describe("coerceFoldResponse — group answers", () => {
  it("keeps a well-formed answer, reading numeric strings and clamping to 0–100", () => {
    const coerced = coerceFoldResponse({
      personas: [
        {
          ...viewer("a", "tough_crowd"),
          still_watching_early: ["55", 30],
          still_watching: [12, -3],
          per_100: { likes: 2, comments: 0, shares: "1", saves: 0, follows: 140 },
        },
      ],
    });
    const parsed = FoldResponseSchema.parse(coerced);
    expect(parsed.personas[0]!.still_watching_early).toEqual([55, 30]);
    expect(parsed.personas[0]!.still_watching).toEqual([12, 0]);
    expect(parsed.personas[0]!.per_100).toEqual({ likes: 2, comments: 0, shares: 1, saves: 0, follows: 100 });
  });

  it("drops a list or the counts when any entry is not a number, instead of filling it in", () => {
    const coerced = coerceFoldResponse({
      personas: [
        {
          ...viewer("a", "tough_crowd"),
          still_watching_early: [55, null],
          still_watching: [12, 4],
          per_100: { likes: 2, comments: 0, shares: 1, saves: 0 }, // no follows
        },
      ],
    });
    const parsed = FoldResponseSchema.parse(coerced);
    expect(parsed.personas[0]!.still_watching_early).toBeUndefined();
    expect(parsed.personas[0]!.still_watching).toEqual([12, 4]);
    expect(parsed.personas[0]!.per_100).toBeUndefined();
  });

  it("parses an answer from before groups existed", () => {
    const parsed = FoldResponseSchema.parse(coerceFoldResponse({ personas: [viewer("a", "tough_crowd")] }));
    expect(parsed.personas[0]).not.toHaveProperty("still_watching", expect.anything());
  });
});

describe("groupAnswerChecked", () => {
  it("keeps a whole answer as it is", () => {
    const warnings: string[] = [];
    const v = viewer("a", "tough_crowd", { still_watching_early: [50, 30], still_watching: [20, 5] });
    expect(groupAnswerChecked(v, 2, warnings)).toBe(v);
    expect(warnings).toEqual([]);
  });

  it("takes both lists off when one has the wrong length, keeps the viewer, and says so", () => {
    const warnings: string[] = [];
    const v = viewer("a", "tough_crowd", { still_watching_early: [50, 30], still_watching: [20], per_100: undefined });
    const checked = groupAnswerChecked(v, 2, warnings);
    expect(checked.still_watching_early).toBeUndefined();
    expect(checked.still_watching).toBeUndefined();
    expect(checked.segment_reactions).toEqual(v.segment_reactions);
    expect(warnings[0]).toMatch(/group answer dropped for a: still_watching_early 2\/2, still_watching 1\/2/);
  });

  it("takes both lists off when only one of them came back", () => {
    const checked = groupAnswerChecked(viewer("a", "tough_crowd", { still_watching: [20, 5] }), 2, []);
    expect(checked.still_watching).toBeUndefined();
  });
});

describe("combineFoldPlays — groups over three plays", () => {
  const play = (early: number[], ends: number[], likes: number): FoldResponse => ({
    personas: [
      viewer(SLOTS[0]!.persona_id, "tough_crowd", {
        still_watching_early: early,
        still_watching: ends,
        per_100: { likes, comments: 0, shares: 0, saves: 0, follows: 0 },
      }),
      viewer(SLOTS[1]!.persona_id, "loyalist"),
    ],
  });

  it("gives each count its middle over the plays, point by point", () => {
    const combined = combineFoldPlays([play([60, 40], [20, 5], 1), play([40, 20], [10, 2], 3), play([50, 35], [30, 8], 2)], SLOTS);
    const tough = combined.personas[0]!;
    expect(tough.still_watching_early).toEqual([50, 35]);
    expect(tough.still_watching).toEqual([20, 5]);
    expect(tough.per_100?.likes).toBe(2);
  });

  it("uses only the plays that gave a group answer", () => {
    const bare: FoldResponse = { personas: [viewer(SLOTS[0]!.persona_id, "tough_crowd"), viewer(SLOTS[1]!.persona_id, "loyalist")] };
    const combined = combineFoldPlays([bare, play([60, 40], [20, 5], 1), play([40, 20], [10, 2], 3)], SLOTS);
    // Two answers: halfway between them.
    expect(combined.personas[0]!.still_watching_early).toEqual([50, 30]);
  });

  it("leaves the group out for a viewer no play answered for", () => {
    const combined = combineFoldPlays([play([60, 40], [20, 5], 1), play([40, 20], [10, 2], 3)], SLOTS);
    expect(combined.personas[1]!.still_watching).toBeUndefined();
    expect(combined.personas[1]!.per_100).toBeUndefined();
  });
});

describe("the heatmap keeps the group", () => {
  it("stores the group's counts on the viewer, and nothing for a viewer without them", () => {
    const fold: FoldResponse = {
      personas: [
        viewer(SLOTS[0]!.persona_id, "tough_crowd", {
          still_watching_early: [52, 31],
          still_watching: [18, 4],
          per_100: { likes: 1, comments: 0, shares: 0, saves: 0, follows: 0 },
        }),
        viewer(SLOTS[1]!.persona_id, "loyalist"),
      ],
    };
    const heatmap = assembleHeatmapPayload(adaptFoldToPass2Results(fold, SLOTS, SEGMENTS), SEGMENTS, DEFAULT_WEIGHTS, "default");
    expect(heatmap.personas[0]).toMatchObject({
      still_watching_early: [52, 31],
      still_watching: [18, 4],
      per_100: { likes: 1, comments: 0, shares: 0, saves: 0, follows: 0 },
    });
    expect(Object.keys(heatmap.personas[1]!)).toEqual(["id", "slot_type", "archetype", "attentions", "swipe_predicted_at", "segment_reasons"]);
  });
});
