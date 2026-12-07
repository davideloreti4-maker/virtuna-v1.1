// src/lib/run-steps/__tests__/derive-skill-end.test.ts
/**
 * A dispatched run that ended without its result (`skill-end`, not ok: it threw, or a generator made no
 * card) gets the cross where it stopped, as a failed run does (`fail`, spec 2026-12-07 §3.3a.4): every
 * step of it still working, or, when all had ended, its LAST step in the words it showed while it worked.
 * Only that run's: never one of the chat's own steps, never a previous dispatch's. A run that returned
 * its result keeps its list.
 */
import { describe, it, expect } from "vitest";
import { GROUNDING_STAGE, deriveSteps, initialSteps, type StepEvent, type StepsState } from "../derive";

function run(skill: string, events: StepEvent[]): { state: StepsState; sent: Array<[string, string, string]> } {
  let state = initialSteps(skill);
  const sent: Array<[string, string, string]> = [];
  for (const event of events) {
    const out = deriveSteps(state, event);
    state = out.state;
    for (const s of out.changed) sent.push([s.id, s.status, s.words]);
  }
  return { state, sent };
}
const stage = (name: string, status: "active" | "done"): StepEvent => ({ type: "stage", name, status });
const SOURCE: StepEvent = { type: "source", handle: "nia.makes", image: null, href: null, views: 2_100_000 };
/** The hooks runner's whole order, every stage ended (hooks/__tests__/route-steps.test.ts measures it). */
const HOOKS_ALL_DONE: StepEvent[] = [
  { type: "dispatch", skill: "hooks" },
  stage(GROUNDING_STAGE, "active"),
  stage(GROUNDING_STAGE, "done"),
  SOURCE,
  stage("Generating", "active"),
  stage("Generating", "done"),
];

describe("a dispatched run that ends without its result", () => {
  it("every stage had ended (it threw after, or made no card): its last step gets the cross, in its working words", () => {
    const { state, sent } = run("chat", [...HOOKS_ALL_DONE, { type: "skill-end", skill: "hooks", ok: false }]);
    expect(sent.slice(-1)).toEqual([["write", "failed", "Writing hooks on its shape"]]);
    expect(state.steps.map((s) => [s.id, s.status])).toEqual([
      ["find", "done"],
      ["source", "done"],
      ["write", "failed"],
    ]);
    // Said once: the turn's later failure sends nothing more for it.
    expect(deriveSteps(state, { type: "fail" }).changed).toEqual([]);
  });

  it("returned its result (ok): its list is left as it is", () => {
    const { state, sent } = run("chat", [...HOOKS_ALL_DONE, { type: "skill-end", skill: "hooks", ok: true }]);
    expect(sent.some(([, status]) => status === "failed")).toBe(false);
    expect(state.steps.map((s) => s.status)).toEqual(["done", "done", "done"]);
  });

  it("a step still working: that one gets the cross, and no finished step is crossed besides", () => {
    const { sent } = run("chat", [...HOOKS_ALL_DONE.slice(0, 5), { type: "skill-end", skill: "hooks", ok: false }]);
    expect(sent.filter(([, status]) => status === "failed")).toEqual([["write", "failed", "Writing hooks on its shape"]]);
  });

  it("the chat's own steps and a previous dispatch's finished run are never the one crossed", () => {
    const { state } = run("chat", [
      { type: "chat-step", frame: { id: "1:0", kind: "web", status: "active", detail: "q" } },
      { type: "chat-step", frame: { id: "1:0", kind: "web", status: "done" } },
      { type: "dispatch", skill: "read" },
      { type: "skill-end", skill: "read", ok: true },
      ...HOOKS_ALL_DONE,
      { type: "chat-step", frame: { id: "4:0", kind: "web", status: "active", detail: "q2" } },
      { type: "chat-step", frame: { id: "4:0", kind: "web", status: "done" } },
      { type: "skill-end", skill: "hooks", ok: false },
    ]);
    expect(state.steps.map((s) => [s.id, s.status, s.words])).toEqual([
      ["tool:1:0", "done", "Searched the web"],
      ["run", "done", "Read it past your audience"],
      ["2:find", "done", "Looked through proven videos"],
      ["2:source", "done", "Picked the video to build on"],
      ["2:write", "failed", "Writing hooks on its shape"],
      ["tool:4:0", "done", "Searched the web"],
    ]);
    // The picked video's handle and views ride its chip, untouched by the cross.
    expect(state.steps.find((s) => s.id === "2:source")!.evidence!.source).toEqual({ handle: "nia.makes", metric: "2.1M views" });
  });

  it("a run that reported no step of its own: nothing to cross, not even an earlier one", () => {
    const { state } = run("chat", [
      { type: "dispatch", skill: "read" },
      { type: "skill-end", skill: "read", ok: true },
      { type: "dispatch", skill: "hooks" },
      { type: "skill-end", skill: "hooks", ok: false },
    ]);
    expect(state.steps).toEqual([{ id: "run", words: "Read it past your audience", status: "done" }]);
  });
});
