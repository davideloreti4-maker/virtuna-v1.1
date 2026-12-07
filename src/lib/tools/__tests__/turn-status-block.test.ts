// src/lib/tools/__tests__/turn-status-block.test.ts
import { describe, expect, it } from "vitest";
import { validateBlock } from "@/lib/tools/block-registry";
import { turnStatusBlock } from "@/lib/tools/blocks";
import { NON_RECORD_BLOCKS } from "@/lib/tools/on-screen";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("turn-status block", () => {
  it("validates each status, and carries the delivered skills on a cut-off turn", () => {
    expect(validateBlock(turnStatusBlock("stopped", TURN)).ok).toBe(true);
    expect(validateBlock(turnStatusBlock("resumed", TURN)).ok).toBe(true);
    const cut = validateBlock(turnStatusBlock("cut-off", TURN, ["hooks"]));
    expect(cut.ok).toBe(true);
    if (cut.ok) expect(cut.block.props).toEqual({ status: "cut-off", turnId: TURN, deliveredSkills: ["hooks"] });
  });

  it("refuses an unknown status or a turnId that is not a uuid", () => {
    expect(validateBlock({ type: "turn-status", props: { status: "paused", turnId: TURN } }).ok).toBe(false);
    expect(validateBlock({ type: "turn-status", props: { status: "stopped", turnId: "t1" } }).ok).toBe(false);
  });

  it("is never replayed to the model as a result", () => {
    expect(NON_RECORD_BLOCKS["turn-status"]).toMatch(/not a result/);
  });
});
