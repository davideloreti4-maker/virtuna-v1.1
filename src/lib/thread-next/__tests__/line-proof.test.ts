// src/lib/thread-next/__tests__/line-proof.test.ts
import { describe, expect, it } from "vitest";

import { IDEA_SHEET_PROVEN, MEAL_PREP_HOOKS, REMIX_CAMERA, RUN_SOURCE, SCRIPT_ONE_SOURCE, hook } from "@/components/thread-next/__tests__/fixtures/answers";

import { blocksOfBody, proofOfLine } from "../line-proof";

const msg = (role: string, blocks: readonly unknown[]) => ({ role, blocks: blocks as { type: string; props: unknown }[] });

describe("proofOfLine", () => {
  it("a hook's line, an idea's title, a script's opener, a remix's hook: that card's own proof", () => {
    const messages = [msg("assistant", [...MEAL_PREP_HOOKS, IDEA_SHEET_PROVEN, SCRIPT_ONE_SOURCE, REMIX_CAMERA])];
    expect(proofOfLine(messages, MEAL_PREP_HOOKS[0]!.props.hookLine)).toMatchObject({ handle: "dij.arc" });
    expect(proofOfLine(messages, IDEA_SHEET_PROVEN.props.title)).toMatchObject({ handle: "study.with.nia" });
    expect(proofOfLine(messages, SCRIPT_ONE_SOURCE.props.openingBeatSeed!)).toMatchObject({ handle: "mealprep.daily", teardownId: "td-run-1" });
    expect(proofOfLine(messages, REMIX_CAMERA.props.adaptedHook)).toMatchObject({ handle: REMIX_CAMERA.props.proof!.handle });
  });

  it("matches the seal's key as stored: trimmed, spaces collapsed", () => {
    const line = MEAL_PREP_HOOKS[0]!.props.hookLine;
    expect(proofOfLine([msg("assistant", MEAL_PREP_HOOKS)], `  ${line.replace(/ /g, "  ")} `)).toMatchObject({ handle: "dij.arc" });
  });

  it("a card without a proof, a line no card holds, a creator's own turn, a blank: none", () => {
    const messages = [msg("user", [hook("Typed by the creator", { proof: RUN_SOURCE })]), msg("assistant", [MEAL_PREP_HOOKS[1]!])];
    expect(proofOfLine(messages, MEAL_PREP_HOOKS[1]!.props.hookLine)).toBeNull();
    expect(proofOfLine(messages, "A line nobody wrote")).toBeNull();
    expect(proofOfLine(messages, "Typed by the creator")).toBeNull();
    expect(proofOfLine(messages, "   ")).toBeNull();
  });

  it("the latest card wins when a line was written twice", () => {
    const line = "The same line twice";
    const older = hook(line, { proof: { ...RUN_SOURCE, handle: "older" } });
    const newer = hook(line, { proof: { ...RUN_SOURCE, handle: "newer" } });
    expect(proofOfLine([msg("assistant", [older]), msg("assistant", [newer])], line)?.handle).toBe("newer");
  });

  it("a malformed proof is no proof", () => {
    const bad = { type: "hook-card", props: { hookLine: "Bad proof", proof: { handle: 7 } } };
    expect(proofOfLine([msg("assistant", [bad])], "Bad proof")).toBeNull();
  });
});

describe("blocksOfBody", () => {
  it("the bare array, or the object form's blocks; anything that is not a block is dropped", () => {
    expect(blocksOfBody([MEAL_PREP_HOOKS[0]])).toHaveLength(1);
    expect(blocksOfBody({ kcGenVersion: 3, blocks: [MEAL_PREP_HOOKS[0], "junk", null, { props: {} }] })).toEqual([MEAL_PREP_HOOKS[0]]);
    expect(blocksOfBody("nope")).toEqual([]);
    expect(blocksOfBody(null)).toEqual([]);
  });
});
