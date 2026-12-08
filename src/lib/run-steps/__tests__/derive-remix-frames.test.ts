/**
 * "Working out why it worked" shows the video's own frames while it works (owner 2026-12-08: proof as big
 * as fits, filling in live, empty slots for what is coming; the old Test filmstrip). The remix runner
 * reports them through the recorder's `frames` (never an `evidence` frame, so the old look's rail is
 * unchanged): first the slots, then the frames as each one is stored. The recorder and deriver are real.
 */
import { describe, expect, it } from "vitest";
import { createRunRecorder } from "../recorder";
import { stepsSummary, type RunStep } from "@/lib/tools/run-steps";
import type { EvidenceItem } from "@/lib/tools/evidence";

const frame = (idx: number): EvidenceItem => ({ kind: "frame", image: `https://proj.supabase.co/storage/v1/object/sign/filmstrips/bp/scrub/${idx}.jpg?token=t`, idx });
const POST = { headline: "Reworking this video", items: [{ kind: "video", label: "seattlehanddoc", image: "https://p16.tiktokcdn-us.com/c.jpeg", metric: "6.2M views" }] };

function remixRun() {
  const sent: Array<{ event: string; data: unknown }> = [];
  const recorder = createRunRecorder({ skill: "remix", send: (event, data) => sent.push({ event, data }) });
  const lastStep = (id: string) => sent.filter((f) => f.event === "run-step").map((f) => f.data as RunStep).filter((s) => s.id === id).at(-1);
  return { recorder, sent, lastStep };
}
const stage = (name: string, status: "active" | "done") => ["stage", { name, status }] as const;

describe("the decode step's frames", () => {
  it("draws its empty slots up front, then fills them as each frame lands; no evidence frame goes out", () => {
    const { recorder, sent, lastStep } = remixRun();
    recorder.send(...stage("Resolving", "active"));
    recorder.send("evidence", POST);
    recorder.send(...stage("Resolving", "done"));
    recorder.send(...stage("Decoding", "active"));
    const evidenceFrames = sent.filter((f) => f.event === "evidence").length;

    recorder.frames("Decoding", { items: [], slots: 6 });
    expect(lastStep("decode")).toEqual({ id: "decode", words: "Working out why it worked", status: "active", evidence: { slots: 6 } });

    recorder.frames("Decoding", { items: [frame(0)], slots: 6 });
    recorder.frames("Decoding", { items: [frame(0), frame(1), frame(2)], slots: 6 });
    expect(lastStep("decode")!.evidence).toEqual({ items: [frame(0), frame(1), frame(2)], slots: 6 });

    // The old look reads `evidence` frames: none was added.
    expect(sent.filter((f) => f.event === "evidence").length).toBe(evidenceFrames);
    // The post stays the get step's chip.
    expect(lastStep("get")!.evidence?.source?.handle).toBe("seattlehanddoc");
  });

  it("once the step is done its leftover slots go; the frames stay, and the line is still built on the post", () => {
    const { recorder } = remixRun();
    recorder.send(...stage("Resolving", "active"));
    recorder.send("evidence", POST);
    recorder.send(...stage("Resolving", "done"));
    recorder.send(...stage("Decoding", "active"));
    recorder.frames("Decoding", { items: [], slots: 6 });
    recorder.frames("Decoding", { items: [frame(0), frame(1), frame(2), frame(3)], slots: 6 });
    recorder.send(...stage("Decoding", "done"));
    recorder.send(...stage("Adapting", "active"));
    recorder.send(...stage("Adapting", "done"));

    const decode = recorder.steps().find((s) => s.id === "decode")!;
    expect(decode.evidence).toEqual({ items: [frame(0), frame(1), frame(2), frame(3)] });
    expect(stepsSummary(recorder.steps())).toBe("Built on @seattlehanddoc · 3 steps");
  });

  it("a frame stored after the step ended still lands on it, without slots", () => {
    const { recorder } = remixRun();
    recorder.send(...stage("Decoding", "active"));
    recorder.send(...stage("Decoding", "done"));
    recorder.frames("Decoding", { items: [frame(0), frame(1)], slots: 6 });
    expect(recorder.steps().find((s) => s.id === "decode")!.evidence).toEqual({ items: [frame(0), frame(1)] });
  });

  it("only frames with a safe picture are kept, at most the slots it named; a stage it does not name gets nothing", () => {
    const { recorder } = remixRun();
    recorder.send(...stage("Decoding", "active"));
    recorder.frames("Decoding", {
      items: [frame(0), { kind: "frame", image: "javascript:alert(1)", idx: 1 }, { kind: "video", image: "https://x.example/v.jpg" }, frame(2), frame(3)],
      slots: 2,
    });
    expect(recorder.steps().find((s) => s.id === "decode")!.evidence).toEqual({ items: [frame(0), frame(2)], slots: 2 });

    const before = recorder.steps();
    recorder.frames("Rendering", { items: [frame(0)], slots: 6 });
    recorder.frames("Adapting", { items: [frame(0)], slots: 6 }); // no adapt step yet
    expect(recorder.steps()).toEqual(before);
  });

  it("a pass that stores nothing takes its slots back: the step draws no empty strip", () => {
    const { recorder, lastStep } = remixRun();
    recorder.send(...stage("Decoding", "active"));
    recorder.frames("Decoding", { items: [], slots: 6 });
    recorder.frames("Decoding", { items: [], slots: 0 });
    expect(lastStep("decode")).toEqual({ id: "decode", words: "Working out why it worked", status: "active" });
    expect(recorder.steps().find((s) => s.id === "decode")!.evidence).toBeUndefined();
  });

  it("after Stop (the live gate closed) a frame changes nothing", () => {
    let live = true;
    const sent: string[] = [];
    const recorder = createRunRecorder({ skill: "remix", send: (e) => sent.push(e), live: () => live });
    recorder.send(...stage("Decoding", "active"));
    live = false;
    recorder.frames("Decoding", { items: [frame(0)], slots: 6 });
    expect(recorder.steps().find((s) => s.id === "decode")!.evidence).toBeUndefined();
  });
});
