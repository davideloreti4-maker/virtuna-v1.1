// src/lib/tools/__tests__/turn-choice-block.test.ts
import { describe, expect, it } from "vitest";
import { validateBlock } from "@/lib/tools/block-registry";
import { turnChoiceBlock } from "@/lib/tools/blocks";
import { NON_RECORD_BLOCKS } from "@/lib/tools/on-screen";
import { partsOf } from "@/lib/thread-next/answer-parts";

const ROW = "3b8f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

describe("turn-choice block (chat regenerate and edit §4.2)", () => {
  it("validates with a uuid and refuses anything else", () => {
    expect(validateBlock(turnChoiceBlock(ROW)).ok).toBe(true);
    expect(validateBlock({ type: "turn-choice", props: { chosen: "m1" } }).ok).toBe(false);
    expect(validateBlock({ type: "turn-choice", props: {} }).ok).toBe(false);
  });

  it("is never replayed to the model as a result", () => {
    expect(NON_RECORD_BLOCKS["turn-choice"]).toMatch(/not a result/);
  });

  it("draws nothing in the new look", () => {
    expect(partsOf([turnChoiceBlock(ROW)])).toEqual([]);
  });
});

describe("markdown `replaces` (chat regenerate and edit §4.1)", () => {
  it("keeps a uuid `replaces` through validation (zod strips undeclared keys)", () => {
    const v = validateBlock({ type: "markdown", props: { text: "best time to post?", replaces: ROW } });
    expect(v.ok && (v.block.props as { replaces?: string }).replaces).toBe(ROW);
  });

  it("refuses a `replaces` that is not a uuid", () => {
    expect(validateBlock({ type: "markdown", props: { text: "q", replaces: "m1" } }).ok).toBe(false);
  });
});
