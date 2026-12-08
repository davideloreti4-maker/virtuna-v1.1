/**
 * `plannedSteps` (spec 2026-12-07 §9, owner 2026-12-08 "yes, show the plan"): the steps a fixed pipeline
 * has not reached yet, drawn dim after its real steps. Projected from the steps the server reported (built
 * here through the real deriver, from the events the runners send), never sent, never stored; a skipped
 * step is removed, never left hollow; a failed run plans nothing.
 */
import { describe, it, expect } from "vitest";
import { GROUNDING_STAGE, deriveSteps, initialSteps, plannedSteps, type PlannedStep, type StepEvent } from "../derive";
import type { RunStep } from "@/lib/tools/run-steps";

/** The run's steps after these events, through the real deriver. */
function stepsAfter(skill: string, events: StepEvent[]): RunStep[] {
  let state = initialSteps(skill);
  for (const event of events) state = deriveSteps(state, event).state;
  return state.steps;
}
const stage = (name: string, status: "active" | "done"): StepEvent => ({ type: "stage", name, status });
const source: StepEvent = { type: "source", handle: "nia.makes", image: null, href: null, views: 2_100_000 };
const words = (planned: PlannedStep[]) => planned.map((p) => [p.id, p.words]);

describe("plannedSteps — grounded skills (find → pick → write)", () => {
  it("hooks with no step yet: all three, the writing plain", () => {
    expect(words(plannedSteps("hooks", []))).toEqual([
      ["find", "Looking through proven videos"],
      ["source", "Picking the video to build on"],
      ["write", "Writing hooks"],
    ]);
  });

  it.each([
    ["ideas", "Finding ideas"],
    ["script", "Writing your script"],
  ])("%s with no step yet says its own plain writing", (skill, write) => {
    expect(words(plannedSteps(skill, [])).at(-1)).toEqual(["write", write]);
  });

  it("the find step working: the pick and the writing are next", () => {
    const steps = stepsAfter("hooks", [stage(GROUNDING_STAGE, "active")]);
    expect(words(plannedSteps("hooks", steps))).toEqual([
      ["source", "Picking the video to build on"],
      ["write", "Writing hooks"],
    ]);
  });

  it("a carried find: the pick builds on the same video", () => {
    const steps = stepsAfter("script", [stage(GROUNDING_STAGE, "active"), { type: "find", carried: true, items: [] }]);
    expect(words(plannedSteps("script", steps))).toEqual([
      ["source", "Building on the same video"],
      ["write", "Writing your script"],
    ]);
  });

  it("the find closed with no video: the pick is removed, never left hollow, and the writing is plain", () => {
    const steps = stepsAfter("hooks", [stage(GROUNDING_STAGE, "active"), stage(GROUNDING_STAGE, "done"), stage("Generating", "active")]);
    // The writing already started here: nothing is left to plan.
    expect(plannedSteps("hooks", steps)).toEqual([]);
    // The neutral close on its own (the list as the client may hold it between the two frames).
    const closed: RunStep[] = [{ id: "find", words: "No proven video to build on", status: "done" }];
    expect(words(plannedSteps("hooks", closed))).toEqual([["write", "Writing hooks"]]);
  });

  it("the source picked: only the writing, on its shape", () => {
    const steps = stepsAfter("hooks", [stage(GROUNDING_STAGE, "active"), stage(GROUNDING_STAGE, "done"), source]);
    expect(words(plannedSteps("hooks", steps))).toEqual([["write", "Writing hooks on its shape"]]);
    expect(words(plannedSteps("ideas", stepsAfter("ideas", [stage(GROUNDING_STAGE, "active"), source])))).toEqual([["write", "Finding ideas in its format"]]);
  });

  it("the writing reported (working or done): nothing left", () => {
    expect(plannedSteps("hooks", stepsAfter("hooks", [stage("Generating", "active")]))).toEqual([]);
    expect(plannedSteps("hooks", stepsAfter("hooks", [stage(GROUNDING_STAGE, "active"), source, stage("Generating", "done")]))).toEqual([]);
  });

  it("any failed step: nothing (the run stopped there)", () => {
    const steps = stepsAfter("hooks", [stage(GROUNDING_STAGE, "active"), { type: "fail" }]);
    expect(steps.some((s) => s.status === "failed")).toBe(true);
    expect(plannedSteps("hooks", steps)).toEqual([]);
  });
});

describe("plannedSteps — the fixed pipelines whose stages speak", () => {
  it("remix after its get: decode, then adapt", () => {
    const steps = stepsAfter("remix", [stage("Resolving", "active"), stage("Resolving", "done")]);
    expect(words(plannedSteps("remix", steps))).toEqual([
      ["decode", "Working out why it worked"],
      ["adapt", "Reworking it for your audience"],
    ]);
    expect(words(plannedSteps("remix", []))).toEqual([
      ["get", "Getting the video"],
      ["decode", "Working out why it worked"],
      ["adapt", "Reworking it for your audience"],
    ]);
  });

  it("explore after its find: the check", () => {
    const steps = stepsAfter("explore", [stage("Pulling outliers", "active")]);
    expect(words(plannedSteps("explore", steps))).toEqual([["check", "Checking them against your audience"]]);
    expect(plannedSteps("explore", stepsAfter("explore", [stage("Pulling outliers", "done"), stage("Scoring for your audience", "active")]))).toEqual([]);
  });

  it("a failed remix plans nothing", () => {
    expect(plannedSteps("remix", stepsAfter("remix", [stage("Resolving", "active"), { type: "fail" }]))).toEqual([]);
  });
});

describe("plannedSteps — runs that add their steps as they happen", () => {
  it.each(["chat", "account", "read", "refine:hooks", "react"])("%s plans nothing", (skill) => {
    expect(plannedSteps(skill, [])).toEqual([]);
  });

  it("account, mid-read: nothing (its two phases race)", () => {
    expect(plannedSteps("account", stepsAfter("account", [stage("Finding your profile", "active")]))).toEqual([]);
  });
});

describe("plannedSteps — a chat turn that dispatches", () => {
  it("plans from the latest dispatch only: its ids prefixed, the first run's steps not counted", () => {
    const steps = stepsAfter("chat", [
      { type: "dispatch", skill: "hooks" },
      stage(GROUNDING_STAGE, "active"),
      source,
      stage("Generating", "active"),
      stage("Generating", "done"),
      { type: "skill-end", skill: "hooks", ok: true },
      { type: "dispatch", skill: "ideas" },
      stage(GROUNDING_STAGE, "active"),
    ]);
    expect(steps.map((s) => s.id)).toEqual(["find", "source", "write", "2:find"]);
    expect(words(plannedSteps("ideas", steps))).toEqual([
      ["2:source", "Picking the video to build on"],
      ["2:write", "Finding ideas"],
    ]);
  });

  it("a second dispatch with no step yet plans its whole pipeline under its prefix", () => {
    const steps: RunStep[] = [
      { id: "find", words: "Looked through proven videos", status: "done" },
      { id: "write", words: "Wrote hooks", status: "done" },
      { id: "2:find", words: "Looking through proven videos", status: "active" },
    ];
    expect(plannedSteps("hooks", steps).map((p) => p.id)).toEqual(["2:source", "2:write"]);
  });

  it("the chat's own steps (tool:…) are not a run's: ignored, even after the dispatch", () => {
    const steps = stepsAfter("chat", [
      { type: "dispatch", skill: "hooks" },
      stage(GROUNDING_STAGE, "active"),
      { type: "chat-step", frame: { id: "3:0", kind: "web", status: "active", detail: "q" } },
      { type: "chat-step", frame: { id: "3:0", kind: "web", status: "done" } },
    ]);
    expect(steps.at(-1)!.id).toBe("tool:3:0");
    expect(words(plannedSteps("hooks", steps))).toEqual([
      ["source", "Picking the video to build on"],
      ["write", "Writing hooks"],
    ]);
    // A failed tool step is not the run's failure either.
    const crossedTool: RunStep[] = [...steps.slice(0, -1), { ...steps.at(-1)!, status: "failed" }];
    expect(plannedSteps("hooks", crossedTool).map((p) => p.id)).toEqual(["source", "write"]);
  });
});

describe("plannedSteps — honesty", () => {
  it("no digit in any planned word, on every skill and stage", () => {
    const lists: Array<[string, RunStep[]]> = [
      ["hooks", []],
      ["ideas", []],
      ["script", []],
      ["remix", []],
      ["explore", []],
      ["hooks", stepsAfter("hooks", [stage(GROUNDING_STAGE, "active")])],
      ["script", stepsAfter("script", [stage(GROUNDING_STAGE, "active"), { type: "find", carried: true, items: [] }])],
      ["ideas", stepsAfter("ideas", [stage(GROUNDING_STAGE, "active"), source])],
      ["remix", stepsAfter("remix", [stage("Resolving", "done")])],
    ];
    for (const [skill, steps] of lists) for (const p of plannedSteps(skill, steps)) expect(p.words).not.toMatch(/\d/);
  });
});
