/**
 * The recorder wraps a route's `send`: frames go out as before, and the run's steps go out beside them
 * (`run-step`), are kept on the question row as they change, ride the answer, and close on an early end.
 * Behind a live gate (the chat's Stop) nothing goes out at all. The deriver is real; the question row
 * is a function the test holds (the database is the I/O edge, tested in question-run).
 */
import { describe, it, expect, vi } from "vitest";
import { createRunRecorder } from "../recorder";
import type { StoredRun } from "@/lib/tools/run-steps";

const NOW = () => new Date("2026-12-07T10:00:00.000Z");

function harness(skill = "hooks", opts: { persist?: (run: StoredRun) => Promise<void>; live?: () => boolean } = {}) {
  const frames: Array<[string, unknown]> = [];
  const recorder = createRunRecorder({ skill, send: (event, data) => frames.push([event, data]), now: NOW, ...opts });
  const steps = () => frames.filter(([event]) => event === "run-step").map(([, data]) => data as { id: string; status: string; words: string });
  return { recorder, frames, steps };
}

describe("createRunRecorder", () => {
  it("every frame goes out as before; a stage also goes out as its step, right after it", () => {
    const { recorder, frames } = harness();
    recorder.send("status", { message: "Generating hooks…" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.send("content", { blocks: [] });
    expect(frames.map(([event]) => event)).toEqual(["status", "stage", "run-step", "content"]);
    // Its empty slots go out with it (owner 2026-12-08): the compared covers fill them.
    expect(frames[2]![1]).toEqual({ id: "find", words: "Looking through proven videos", status: "active", evidence: { slots: 6 } });
  });

  it("the source frame (a HookProof) closes the find step and becomes the picked step, with its cover and its views in the chip", () => {
    const { recorder, steps } = harness();
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.send("stage", { name: "Finding proven outliers", status: "done" });
    recorder.send("source", { handle: "nia.makes", coverUrl: "https://cdn.example/c.jpg", videoUrl: null, views: 2_100_000, multiplier: 14 });
    expect(steps()).toEqual([
      { id: "find", words: "Looking through proven videos", status: "active", evidence: { slots: 6 } },
      // Done: no empty slot beside a finished step.
      { id: "find", words: "Looked through proven videos", status: "done" },
      { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", metric: "2.1M views" } } },
    ]);
  });

  it("found (the compared videos, decision 24): the find step's covers, and NO frame of its own beyond the run-step", () => {
    const { recorder, frames } = harness();
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.found({ carried: false, items: [{ kind: "video", image: "https://cdn.example/a.jpg", label: "creator_a" }] });
    expect(frames.map(([event]) => event)).toEqual(["stage", "run-step", "run-step"]);
    expect(frames[2]![1]).toEqual({
      id: "find",
      words: "Looking through proven videos",
      status: "active",
      evidence: { items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] },
    });
    // Never an `evidence` frame: the old look's rail must not change.
    expect(frames.some(([event]) => event === "evidence")).toBe(false);
  });

  it("found keeps the covers on the question row, and the picked step's frame after it carries its chip", async () => {
    const writes: StoredRun[] = [];
    const { recorder, frames } = harness("hooks", { persist: async (run) => void writes.push(run) });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.found({ carried: false, items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] });
    await recorder.flush();
    expect(writes.at(-1)!.steps).toEqual([
      { id: "find", words: "Looking through proven videos", status: "active", evidence: { items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] } },
    ]);
    recorder.send("source", { handle: "nia.makes", coverUrl: null, videoUrl: null, views: 2_100_000 });
    // The source frame itself goes out untouched, then the closed find step (its covers kept) and the pick.
    expect(frames.slice(-3)).toEqual([
      ["source", { handle: "nia.makes", coverUrl: null, videoUrl: null, views: 2_100_000 }],
      ["run-step", { id: "find", words: "Looked through proven videos", status: "done", evidence: { items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] } }],
      ["run-step", { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } }],
    ]);
  });

  it("found for a carried run: the find step says so, with no covers", () => {
    const { recorder, steps } = harness("script");
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.found({ carried: true, items: [] });
    expect(steps().at(-1)).toEqual({ id: "find", words: "Finding the video it was built on", status: "active" });
  });

  it("found behind a closed live gate does nothing", async () => {
    let live = true;
    const writes: StoredRun[] = [];
    const { recorder, frames } = harness("chat", { live: () => live, persist: async (run) => void writes.push(run) });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    await recorder.flush();
    live = false;
    const before = frames.length;
    const written = writes.length;
    recorder.found({ carried: true, items: [] });
    await recorder.flush();
    expect(frames).toHaveLength(before);
    expect(writes).toHaveLength(written);
    expect(recorder.steps()[0]!.words).toBe("Looking through proven videos");
  });

  it("a malformed stage, evidence or source frame passes through and makes no step", () => {
    const { recorder, frames, steps } = harness();
    recorder.send("stage", { name: 3, status: "active" });
    recorder.send("evidence", { headline: "" });
    recorder.send("source", { nope: true });
    recorder.send("stage", null);
    expect(frames).toHaveLength(4);
    expect(steps()).toEqual([]);
  });

  it("an error marks every working step failed, and the stored run ended", async () => {
    const writes: StoredRun[] = [];
    const { recorder, steps } = harness("hooks", { persist: async (run) => void writes.push(run) });
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("error", { message: "boom" });
    await recorder.flush();
    expect(steps().map((s) => s.status)).toEqual(["active", "failed"]);
    expect(writes.at(-1)).toMatchObject({ skill: "hooks", ended: "failed", steps: [{ id: "write", status: "failed" }] });
  });

  it("names its run on the question at once, then keeps it as it goes; a burst while a write is out costs one more write", async () => {
    const writes: StoredRun[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const persist = vi.fn(async (run: StoredRun) => {
      writes.push(run);
      await gate;
    });
    const { recorder } = harness("hooks", { persist });
    await Promise.resolve(); // the first write starts: the run named, no step yet
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.send("stage", { name: "Finding proven outliers", status: "done" });
    recorder.send("source", { handle: "nia.makes", coverUrl: null, videoUrl: null, views: null });
    recorder.send("stage", { name: "Generating", status: "active" });
    release();
    await recorder.flush();
    expect(persist).toHaveBeenCalledTimes(2);
    expect(writes[0]).toEqual({ skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [] });
    expect(writes[1]!.steps.map((s) => s.id)).toEqual(["find", "source", "write"]);
  });

  it("a write that throws is logged and the run goes on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { recorder, steps } = harness("hooks", {
      persist: async () => {
        throw new Error("db down");
      },
    });
    recorder.send("stage", { name: "Generating", status: "active" });
    await recorder.flush();
    expect(steps()).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("the answer takes the steps once; a run with none gives the answer nothing", () => {
    expect(harness().recorder.forAnswer()).toBeUndefined();
    const { recorder } = harness();
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("stage", { name: "Generating", status: "done" });
    expect(recorder.forAnswer()).toEqual({ steps: [{ id: "write", words: "Wrote hooks", status: "done" }] });
    expect(recorder.forAnswer()).toBeUndefined();
  });

  it("the chat's own step frames go out untouched (the live line) and become its checkpoints; a lookup's web-sources block names its pages", () => {
    const { recorder, frames, steps } = harness("chat");
    recorder.send("step", { id: "1:0", kind: "web", status: "active", detail: "best time to post" });
    recorder.send("step", { id: "1:0", kind: "web", status: "done" });
    recorder.send("block", { block: { type: "web-sources", props: { sources: [{ url: "https://www.later.com/x", title: "Later" }] } } });
    recorder.send("block", { block: { type: "hook-card", props: {} } });
    expect(frames.filter(([event]) => event === "step")).toEqual([
      ["step", { id: "1:0", kind: "web", status: "active", detail: "best time to post" }],
      ["step", { id: "1:0", kind: "web", status: "done" }],
    ]);
    expect(steps()).toEqual([
      { id: "tool:1:0", words: "Searching the web", status: "active", evidence: { query: "best time to post" } },
      { id: "tool:1:0", words: "Searched the web", status: "done", evidence: { query: "best time to post" } },
      { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com"] } },
    ]);
    // A malformed step frame still goes out (the client's own parse decides) and makes no checkpoint.
    recorder.send("step", { id: 3 });
    expect(frames.at(-1)).toEqual(["step", { id: 3 }]);
    expect(steps()).toHaveLength(3);
  });

  it("an emit_card call is a step only when its composed-card block went out before its end", async () => {
    // The chat loop sends a call's composed-card block(s) just before that call's step `done`.
    const writes: StoredRun[] = [];
    const { recorder, frames, steps } = harness("chat", { persist: async (run) => void writes.push(run) });
    const card = { type: "composed-card", props: { title: "Three openers" } };
    recorder.send("step", { id: "2:0", kind: "card", status: "active" });
    recorder.send("block", { block: card });
    recorder.send("step", { id: "2:0", kind: "card", status: "done" });
    await recorder.flush();
    // The block itself still goes out untouched.
    expect(frames.filter(([event]) => event === "block")).toEqual([["block", { block: card }]]);
    expect(steps()).toEqual([{ id: "tool:2:0", words: "Put it in a card", status: "done" }]);
    expect(writes.at(-1)!.steps).toEqual([{ id: "tool:2:0", words: "Put it in a card", status: "done" }]);
    expect(recorder.forAnswer()).toEqual({ steps: [{ id: "tool:2:0", words: "Put it in a card", status: "done" }] });

    // The same call with no card block (refused, or it never ran): no step, nothing stored.
    const bare = harness("chat", { persist: async (run) => void writes.push(run) });
    bare.recorder.send("step", { id: "2:0", kind: "card", status: "active" });
    bare.recorder.send("step", { id: "2:0", kind: "card", status: "done" });
    await bare.recorder.flush();
    expect(bare.steps()).toEqual([]);
    expect(bare.recorder.steps()).toEqual([]);
    expect(bare.recorder.forAnswer()).toBeUndefined();
  });

  it("a chat's tools, then its dispatch: the stored skill follows the dispatch", async () => {
    const writes: StoredRun[] = [];
    const { recorder, steps } = harness("chat", { persist: async (run) => void writes.push(run) });
    recorder.send("step", { id: "1:0", kind: "web", status: "active", detail: "q" });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    await recorder.flush();
    expect(steps().map((s) => s.id)).toEqual(["tool:1:0", "find"]);
    expect(writes.at(-1)!.skill).toBe("hooks");
  });

  it("a dispatched read's end closes its one step", () => {
    const { recorder, steps } = harness("chat");
    recorder.send("dispatch", { skill: "read" });
    recorder.skillEnd("read", true);
    expect(steps().map((s) => [s.id, s.status, s.words])).toEqual([
      ["run", "active", "Reading it past your audience"],
      ["run", "done", "Read it past your audience"],
    ]);
  });

  it("a dispatched run that throws: its working steps go out crossed; the chat's own step is not its to cross", () => {
    const { recorder, steps } = harness("chat");
    recorder.send("step", { id: "1:0", kind: "web", status: "active", detail: "q" });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.skillEnd("hooks", false);
    expect(steps().at(-1)).toEqual({ id: "find", words: "Looking through proven videos", status: "failed" });
    expect(recorder.steps().map((s) => [s.id, s.status])).toEqual([
      ["tool:1:0", "active"],
      ["find", "failed"],
    ]);
  });

  it("behind a closed live gate (the chat's Stop) nothing goes out, nothing is derived, nothing is kept", async () => {
    let live = true;
    const writes: StoredRun[] = [];
    const { recorder, frames } = harness("chat", { live: () => live, persist: async (run) => void writes.push(run) });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    await recorder.flush();
    const before = frames.length;
    const writesBefore = writes.length;
    live = false;
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("source", { handle: "nia.makes", coverUrl: null, videoUrl: null, views: null });
    recorder.send("step", { id: "1:0", kind: "web", status: "active" });
    recorder.send("block", { block: { type: "composed-card", props: {} } });
    recorder.skillEnd("hooks", true);
    await recorder.flush();
    expect(frames).toHaveLength(before);
    expect(writes).toHaveLength(writesBefore);
    expect(recorder.steps().map((s) => s.id)).toEqual(["find"]);
  });

  it("fail (a run that made nothing, with no error frame): the working step's cross goes out as its step, the run is stored as ended, and no frame of the route's own is sent", async () => {
    const writes: StoredRun[] = [];
    const { recorder, frames, steps } = harness("script", { persist: async (run) => void writes.push(run) });
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.fail();
    await recorder.flush();
    expect(frames.map(([event]) => event)).toEqual(["stage", "run-step", "run-step"]);
    expect(steps().at(-1)).toEqual({ id: "write", words: "Writing your script", status: "failed" });
    expect(writes.at(-1)).toMatchObject({ skill: "script", ended: "failed", steps: [{ id: "write", status: "failed" }] });
  });

  it("fail with every step done (the writing came back empty): the last step's cross goes out, the run is stored as ended", async () => {
    const writes: StoredRun[] = [];
    const { recorder, frames, steps } = harness("ideas", { persist: async (run) => void writes.push(run) });
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("stage", { name: "Generating", status: "done" });
    const sent = frames.length;
    recorder.fail();
    await recorder.flush();
    expect(frames.slice(sent).map(([event]) => event)).toEqual(["run-step"]);
    expect(steps().at(-1)).toEqual({ id: "write", words: "Finding ideas", status: "failed" });
    expect(writes.at(-1)).toMatchObject({ skill: "ideas", ended: "failed", steps: [{ id: "write", status: "failed", words: "Finding ideas" }] });
  });

  it("an error frame after every step finished: the last step gets the cross too", async () => {
    const writes: StoredRun[] = [];
    const { recorder, steps } = harness("hooks", { persist: async (run) => void writes.push(run) });
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("stage", { name: "Generating", status: "done" });
    recorder.send("error", { message: "the cards could not be saved" });
    await recorder.flush();
    expect(steps().map((s) => [s.id, s.status])).toEqual([
      ["write", "active"],
      ["write", "done"],
      ["write", "failed"],
    ]);
    expect(writes.at(-1)).toMatchObject({ ended: "failed", steps: [{ id: "write", status: "failed", words: "Writing hooks" }] });
  });

  it("fail behind a closed live gate does nothing", async () => {
    const writes: StoredRun[] = [];
    let live = true;
    const { recorder, frames } = harness("hooks", { live: () => live, persist: async (run) => void writes.push(run) });
    recorder.send("stage", { name: "Generating", status: "active" });
    await recorder.flush();
    const sent = frames.length;
    const written = writes.length;
    live = false;
    recorder.fail();
    await recorder.flush();
    expect(frames).toHaveLength(sent);
    expect(writes).toHaveLength(written);
    expect(recorder.steps().at(-1)!.status).toBe("active");
  });

  it("close (an early end): the working steps get the cross without a frame, the run is stored as ended, the list goes to the saved row once", async () => {
    const writes: StoredRun[] = [];
    let live = true;
    const { recorder, frames } = harness("chat", { live: () => live, persist: async (run) => void writes.push(run) });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    live = false;
    const sent = frames.length;
    expect(recorder.close()).toEqual({ steps: [{ id: "find", words: "Looking through proven videos", status: "failed" }] });
    await recorder.flush();
    expect(frames).toHaveLength(sent);
    expect(writes.at(-1)).toMatchObject({ ended: "failed", steps: [{ id: "find", status: "failed" }] });
    expect(recorder.close()).toBeUndefined();
    expect(recorder.forAnswer()).toBeUndefined();
  });

  // Final review (A3): every route awaits `flush` before closing its stream, so one hung write held the
  // chat open (Stop up, chips waiting) until maxDuration. It now waits at most 2 s, and says so once.
  it("flush waits at most 2 s for a write that never lands, then resolves and warns once", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { recorder } = harness("hooks", { persist: () => new Promise<void>(() => {}) });
      recorder.send("stage", { name: "Generating", status: "active" });
      let flushed = false;
      void recorder.flush().then(() => {
        flushed = true;
      });
      await vi.advanceTimersByTimeAsync(1_999);
      expect(flushed).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(flushed).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith("[run-steps] progress write still pending at close (not awaited)");
      // A second flush (the route's finally after an early close) waits its cap again, without a second warning.
      let again = false;
      void recorder.flush().then(() => {
        again = true;
      });
      await vi.advanceTimersByTimeAsync(2_000);
      expect(again).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  it("flush resolves as soon as the writes land, with no warning and no timer left behind", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const writes: StoredRun[] = [];
      const { recorder } = harness("hooks", { persist: async (run) => void writes.push(run) });
      recorder.send("stage", { name: "Generating", status: "active" });
      await recorder.flush();
      expect(writes.at(-1)!.steps.at(-1)!.status).toBe("active");
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });
});
