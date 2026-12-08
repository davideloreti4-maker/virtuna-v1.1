// src/lib/thread-next/__tests__/left-runs.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { forgetLeftRuns, leaveRun, leftRunFor, subscribeLeftRuns } from "../left-runs";
import type { RunStep } from "@/lib/tools/run-steps";

const FIND: RunStep = { id: "find", words: "Looking through proven videos", status: "active" };
const FOUND: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
const run = (over: Partial<Parameters<typeof leaveRun>[0]> = {}) => ({ threadId: "t1", skill: "hooks", startedAt: 1_000, steps: [FIND], ...over });

beforeEach(() => forgetLeftRuns());

describe("left runs", () => {
  it("a run let go is found by its chat, whatever words its question was stored in; no other chat finds it", () => {
    leaveRun(run());
    expect(leftRunFor("t1")).toMatchObject({ skill: "hooks", steps: [FIND], startedAt: 1_000 });
    expect(leftRunFor("t2")).toBeNull();
    expect(leftRunFor(null)).toBeNull();
  });

  it("its later steps replace the earlier ones and tell every listener; the snapshot keeps its identity between changes", () => {
    const sink = leaveRun(run());
    const heard = vi.fn();
    const stop = subscribeLeftRuns(heard);
    const before = leftRunFor("t1");
    expect(leftRunFor("t1")).toBe(before);
    sink.steps([FOUND]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(leftRunFor("t1")!.steps).toEqual([FOUND]);
    expect(leftRunFor("t1")).not.toBe(before);
    stop();
    sink.steps([FIND]);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("its end removes it; a write after the end does nothing", () => {
    const sink = leaveRun(run());
    sink.end();
    expect(leftRunFor("t1")).toBeNull();
    sink.steps([FOUND]);
    expect(leftRunFor("t1")).toBeNull();
  });

  it("a newer run in the same chat takes its place: the older one can neither write nor end it", () => {
    const older = leaveRun(run());
    leaveRun(run({ skill: "script", steps: [] }));
    older.steps([FOUND]);
    older.end();
    expect(leftRunFor("t1")).toMatchObject({ skill: "script", steps: [] });
  });
});
