/**
 * The run's end on its question row (live sample D1, D2, D4 of 2026-12-08). A reopened wait has no stream:
 * it reads the question row, and a chat turn stores several answer rows over time, so the first answer row
 * is not the end. `end()` says the run is over and its answer rows are stored (`ended: "done"`); a failed
 * run stays `failed`. A chat turn's question carries its `turnId`, so a reloaded tab can stop it. The
 * deriver and the recorder are real; the question row is a function the test holds (the database is the
 * I/O edge, tested in question-run and the routes' route-end tests).
 */
import { describe, it, expect } from "vitest";
import { createRunRecorder } from "../recorder";
import type { StoredRun } from "@/lib/tools/run-steps";

const NOW = () => new Date("2026-12-08T10:00:00.000Z");

function harness(skill = "hooks", opts: { live?: () => boolean; turnId?: string } = {}) {
  const writes: StoredRun[] = [];
  const frames: Array<[string, unknown]> = [];
  const recorder = createRunRecorder({
    skill,
    send: (event, data) => frames.push([event, data]),
    persist: async (run) => void writes.push(structuredClone(run)),
    now: NOW,
    ...opts,
  });
  return { recorder, writes, frames };
}

describe("RunRecorder.end", () => {
  it("after the run's steps: the stored run ends `done`, its steps as they stood", async () => {
    const { recorder, writes } = harness();
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("stage", { name: "Generating", status: "done" });
    await recorder.flush();
    expect(writes.at(-1)!.ended).toBeUndefined();

    recorder.end();
    await recorder.flush();
    expect(writes.at(-1)).toEqual({
      skill: "hooks",
      startedAt: "2026-12-08T10:00:00.000Z",
      steps: [{ id: "write", words: "Wrote hooks", status: "done" }],
      ended: "done",
    });
  });

  it("after a failure: the run stays `failed`, and no write says otherwise", async () => {
    const { recorder, writes } = harness();
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.fail();
    await recorder.flush();
    const written = writes.length;
    expect(writes.at(-1)!.ended).toBe("failed");

    recorder.end();
    await recorder.flush();
    expect(writes.at(-1)!.ended).toBe("failed");
    expect(writes).toHaveLength(written);
  });

  it("after an early end (`close`, the chat's Stop): stays `failed`", async () => {
    const { recorder, writes } = harness("chat", { live: () => false });
    recorder.close();
    recorder.end();
    await recorder.flush();
    expect(writes.at(-1)!.ended).toBe("failed");
  });

  it("twice: one more write at most", async () => {
    const { recorder, writes } = harness();
    recorder.send("stage", { name: "Generating", status: "active" });
    await recorder.flush();
    const before = writes.length;
    recorder.end();
    recorder.end();
    await recorder.flush();
    recorder.end();
    await recorder.flush();
    expect(writes.length - before).toBe(1);
    expect(writes.at(-1)!.ended).toBe("done");
  });

  it("behind no live gate (the run's rows are stored, whoever is reading), and it sends no frame", async () => {
    const { recorder, writes, frames } = harness("chat", { live: () => false });
    const sent = frames.length;
    recorder.end();
    await recorder.flush();
    expect(writes.at(-1)!.ended).toBe("done");
    expect(frames).toHaveLength(sent);
  });

  it("the write lands on the same chain as the steps: never before a step write still out", async () => {
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let reached!: () => void;
    const inFlight = new Promise<void>((r) => (reached = r));
    const recorder = createRunRecorder({
      skill: "hooks",
      send: () => {},
      now: NOW,
      persist: async (run) => {
        if (run.steps.length === 1 && !run.ended) {
          reached();
          await gate;
        }
        order.push(run.ended ? `ended ${run.ended}` : `steps ${run.steps.length}`);
      },
    });
    await recorder.flush();
    recorder.send("stage", { name: "Generating", status: "active" });
    // The step's write is out (a slow round trip) when the run ends.
    await inFlight;
    recorder.end();
    release();
    await recorder.flush();
    expect(order).toEqual(["steps 0", "steps 1", "ended done"]);
  });
});

describe("a chat turn's question carries its turnId (D2)", () => {
  it("from the first write: a reloaded tab can stop the turn with it", async () => {
    const { recorder, writes } = harness("chat", { turnId: "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11" });
    await recorder.flush();
    expect(writes[0]).toMatchObject({ skill: "chat", turnId: "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11" });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.end();
    await recorder.flush();
    expect(writes.at(-1)).toMatchObject({ skill: "hooks", turnId: "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11", ended: "done" });
  });

  it("a run with no turnId stores none", async () => {
    const { recorder, writes } = harness("hooks");
    await recorder.flush();
    expect(writes[0]).not.toHaveProperty("turnId");
  });
});

describe("D4 as designed: the stored skill is the LATEST run's", () => {
  it("a chat turn that dispatches hooks, then read_concept, stores `read` (like the client's dispatchedSkill and stampedSkillOf)", async () => {
    const { recorder, writes } = harness("chat");
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.send("source", { handle: "nia.makes", coverUrl: null, videoUrl: null, views: 2_100_000 });
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("stage", { name: "Generating", status: "done" });
    recorder.skillEnd("hooks", true);
    recorder.send("dispatch", { skill: "read" });
    recorder.skillEnd("read", true);
    recorder.end();
    await recorder.flush();
    const stored = writes.at(-1)!;
    expect(stored.skill).toBe("read");
    // Both runs' steps are kept: the first's unprefixed, the second's under "2:".
    expect(stored.steps.map((s) => s.id)).toEqual(["find", "source", "write", "2:run"]);
    expect(stored.ended).toBe("done");
  });
});
