/**
 * All six compared covers (owner 2026-12-08, spec §9): the find step goes out with `slots` while it looks
 * (the empty tiles drawn up front), the real covers replace them whole, and a step that stopped looking
 * draws no empty tile — the neutral close, a carried find, the pick, a cross. The deriver is real.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GROUNDING_STAGE, MAX_FIND_COVERS, deriveSteps, initialSteps, type StepEvent, type StepsState } from "../derive";
import type { RunStep } from "@/lib/tools/run-steps";

function run(skill: string, events: StepEvent[]): { state: StepsState; sent: RunStep[] } {
  let state = initialSteps(skill);
  const sent: RunStep[] = [];
  for (const event of events) {
    const out = deriveSteps(state, event);
    state = out.state;
    sent.push(...out.changed);
  }
  return { state, sent };
}
const stage = (name: string, status: "active" | "done"): StepEvent => ({ type: "stage", name, status });
const covers = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: "video" as const, image: `https://cdn.example/${i}.jpg` }));
const found = (carried: boolean, items: ReturnType<typeof covers>): StepEvent => ({ type: "find", carried, items });
const source: StepEvent = { type: "source", handle: "nia.makes", image: null, href: null, views: 2_100_000 };

describe("the find step's slots", () => {
  it("six, the same cap the grounding seam reports by", () => {
    expect(MAX_FIND_COVERS).toBe(6);
    const gather = readFileSync(join(__dirname, "../../grounding/gather-for-run.ts"), "utf8");
    expect(gather).toContain(`const MAX_FIND_COVERS = ${MAX_FIND_COVERS};`);
  });

  it.each(["hooks", "ideas", "script"])("%s: lit by grounding, the find step goes out with its empty slots", (skill) => {
    const { sent } = run(skill, [stage(GROUNDING_STAGE, "active")]);
    expect(sent).toEqual([{ id: "find", words: "Looking through proven videos", status: "active", evidence: { slots: MAX_FIND_COVERS } }]);
  });

  it("a chat's dispatched run lights its find step with slots too, under its own prefix", () => {
    const { sent } = run("chat", [{ type: "dispatch", skill: "hooks" }, { type: "skill-end", skill: "hooks", ok: true }, { type: "dispatch", skill: "ideas" }, stage(GROUNDING_STAGE, "active")]);
    expect(sent.at(-1)).toEqual({ id: "2:find", words: "Looking through proven videos", status: "active", evidence: { slots: MAX_FIND_COVERS } });
  });

  it("the compared covers replace the slots whole: all six, a seventh dropped", () => {
    const { state, sent } = run("hooks", [stage(GROUNDING_STAGE, "active"), found(false, covers(7))]);
    expect(sent.at(-1)!.evidence).toEqual({ items: covers(6) });
    expect(state.steps[0]!.evidence).not.toHaveProperty("slots");
  });

  it("fewer covers than slots: the covers alone (the pick compared what there was)", () => {
    const { state } = run("hooks", [stage(GROUNDING_STAGE, "active"), found(false, covers(2))]);
    expect(state.steps[0]!.evidence).toEqual({ items: covers(2) });
  });

  it("a carried find: no slots, no covers (it looked nothing through)", () => {
    const { state, sent } = run("script", [stage(GROUNDING_STAGE, "active"), found(true, covers(3))]);
    expect(sent.at(-1)).toEqual({ id: "find", words: "Finding the video it was built on", status: "active" });
    expect(state.steps[0]).not.toHaveProperty("evidence");
  });

  it("the neutral close ('No proven video to build on') carries neither slots nor covers", () => {
    for (const before of [[], [found(false, covers(3))]]) {
      const { state } = run("hooks", [stage(GROUNDING_STAGE, "active"), ...before, stage(GROUNDING_STAGE, "done"), stage("Generating", "active")]);
      expect(state.steps[0]).toEqual({ id: "find", words: "No proven video to build on", status: "done" });
    }
  });

  it("the pick closes the find step: its covers kept, never an empty slot beside a finished step", () => {
    const noReport = run("hooks", [stage(GROUNDING_STAGE, "active"), source]);
    expect(noReport.state.steps[0]).toEqual({ id: "find", words: "Looked through proven videos", status: "done" });
    const reported = run("hooks", [stage(GROUNDING_STAGE, "active"), found(false, covers(4)), source]);
    expect(reported.state.steps[0]).toEqual({ id: "find", words: "Looked through proven videos", status: "done", evidence: { items: covers(4) } });
  });

  it("a find step crossed while it looked: no empty slots beside the cross", () => {
    const { state } = run("hooks", [stage(GROUNDING_STAGE, "active"), { type: "fail" }]);
    expect(state.steps[0]).toEqual({ id: "find", words: "Looking through proven videos", status: "failed" });
  });

  it("only the find step has slots: the writing, the pick and the stages of other runs never do", () => {
    const { state } = run("hooks", [stage(GROUNDING_STAGE, "active"), source, stage("Generating", "active")]);
    for (const step of state.steps) expect(step.evidence?.slots).toBeUndefined();
    expect(run("remix", [stage("Resolving", "active")]).state.steps[0]).toEqual({ id: "get", words: "Getting the video", status: "active" });
  });
});
