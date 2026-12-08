/**
 * The wire's 2026-12-08 additions (spec §9, live sample D1/D2): a step's `slots` (the pictures it will
 * fill, drawn as empty slots until they land), a question's run that ended `done`, and a chat turn's
 * `turnId`. Total parsers: anything malformed is dropped, never thrown.
 */
import { describe, it, expect } from "vitest";
import { MAX_SLOTS, parseRunStep, parseStoredRun } from "@/lib/tools/run-steps";

const FIND = { id: "find", words: "Looking through proven videos", status: "active" as const };
const START = "2026-12-08T10:00:00.000Z";

describe("evidence.slots", () => {
  it("keeps a whole number from one to MAX_SLOTS", () => {
    expect(MAX_SLOTS).toBe(12);
    for (const slots of [1, 6, 12]) expect(parseRunStep({ ...FIND, evidence: { slots } })).toEqual({ ...FIND, evidence: { slots } });
  });

  it.each([0, 13, 2.5, -1, "6", null, Number.NaN, Number.POSITIVE_INFINITY])("refuses %s", (slots) => {
    expect(parseRunStep({ ...FIND, evidence: { slots } })).toEqual(FIND);
  });

  it("rides beside the covers that have landed", () => {
    const items = [{ kind: "video", image: "https://cdn.example/a.jpg" }];
    expect(parseRunStep({ ...FIND, evidence: { items, slots: 6 } })!.evidence).toEqual({ items, slots: 6 });
  });
});

describe("parseStoredRun — the run's end and its turn", () => {
  it("keeps `ended: done` (the answer rows are all stored) and `ended: failed`", () => {
    expect(parseStoredRun({ skill: "hooks", startedAt: START, steps: [], ended: "done" })).toEqual({ skill: "hooks", startedAt: START, steps: [], ended: "done" });
    expect(parseStoredRun({ skill: "hooks", startedAt: START, steps: [], ended: "failed" })!.ended).toBe("failed");
  });

  it("drops an `ended` it does not know", () => {
    for (const ended of ["other", "DONE", true, 1]) {
      expect(parseStoredRun({ skill: "hooks", startedAt: START, steps: [], ended })).toEqual({ skill: "hooks", startedAt: START, steps: [] });
    }
  });

  it("keeps a chat turn's turnId; drops one that is not text", () => {
    const turnId = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
    expect(parseStoredRun({ skill: "chat", startedAt: START, steps: [], turnId })).toEqual({ skill: "chat", startedAt: START, steps: [], turnId });
    expect(parseStoredRun({ skill: "chat", startedAt: START, steps: [], turnId: 42 })).not.toHaveProperty("turnId");
    expect(parseStoredRun({ skill: "chat", startedAt: START, steps: [], turnId: "" })).not.toHaveProperty("turnId");
  });
});
