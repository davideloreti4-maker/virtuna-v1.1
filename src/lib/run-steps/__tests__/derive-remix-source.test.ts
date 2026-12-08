/**
 * A remix is built on the post it resolved (live run 2026-12-08, @seattlehanddoc): that post is the run's
 * source, so its chip is `evidence.source` on the "get" step, and the folded line reads
 * "Built on @seattlehanddoc · 3 steps" — not "Got the video · 3 steps". The recorder and the deriver are
 * real; the frames are the ones the remix runner sends, in its order.
 */
import { describe, expect, it } from "vitest";
import { createRunRecorder } from "../recorder";
import { stepsSummary, type RunStep } from "@/lib/tools/run-steps";

const POST = {
  headline: "Reworking this video",
  items: [
    {
      kind: "video",
      label: "seattlehanddoc",
      image: "https://p16-sign.tiktokcdn-us.com/cover.jpeg",
      href: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047",
      metric: "6.2M views",
    },
  ],
};

function remixRun() {
  const sent: Array<{ event: string; data: unknown }> = [];
  const recorder = createRunRecorder({ skill: "remix", send: (event, data) => sent.push({ event, data }) });
  const runSteps = () => sent.filter((f) => f.event === "run-step").map((f) => f.data as RunStep);
  return { recorder, sent, runSteps };
}

const stage = (name: string, status: "active" | "done") => ["stage", { name, status }] as const;

describe("a remix's resolved post is its source", () => {
  it("while the video is still being fetched, the post's chip is the get step's source", () => {
    const { recorder, runSteps } = remixRun();
    recorder.send(...stage("Resolving", "active"));
    recorder.send("evidence", POST);

    const get = runSteps().at(-1)!;
    expect(get).toMatchObject({ id: "get", words: "Getting the video", status: "active" });
    expect(get.evidence?.source).toEqual({
      handle: "seattlehanddoc",
      image: POST.items[0]!.image,
      href: POST.items[0]!.href,
      metric: "6.2M views",
    });
    // One picture, said once: the chip, never the same post again as a strip tile.
    expect(get.evidence?.items).toBeUndefined();
  });

  it("the chip stays on the get step as the run moves on, and the folded line is built on the post", () => {
    const { recorder } = remixRun();
    recorder.send(...stage("Resolving", "active"));
    recorder.send("evidence", POST);
    recorder.send(...stage("Resolving", "done"));
    recorder.send(...stage("Decoding", "active"));
    recorder.send(...stage("Decoding", "done"));
    recorder.send(...stage("Adapting", "active"));
    recorder.send(...stage("Adapting", "done"));

    const steps = recorder.steps();
    expect(steps.map((s) => [s.id, s.words, s.status])).toEqual([
      ["get", "Got the video", "done"],
      ["decode", "Worked out why it worked", "done"],
      ["adapt", "Reworked it for your audience", "done"],
    ]);
    expect(steps[0]!.evidence?.source?.handle).toBe("seattlehanddoc");
    expect(steps[1]!.evidence?.source).toBeUndefined();
    expect(stepsSummary(steps)).toBe("Built on @seattlehanddoc · 3 steps");
    // What the answer row stores is the same list.
    expect(stepsSummary(recorder.forAnswer()!.steps)).toBe("Built on @seattlehanddoc · 3 steps");
  });

  it("a post that lands after the get step ended (the order before 2026-12-08) is still the get step's source", () => {
    const { recorder } = remixRun();
    recorder.send(...stage("Resolving", "active"));
    recorder.send(...stage("Resolving", "done"));
    recorder.send("evidence", POST);
    recorder.send(...stage("Decoding", "active"));

    const [get, decode] = recorder.steps();
    expect(get!.evidence?.source?.handle).toBe("seattlehanddoc");
    expect(decode!.evidence).toBeUndefined();
  });

  it("a post with no handle is no source: its cover stays a picture, and the line keeps the step's words", () => {
    const { recorder } = remixRun();
    recorder.send(...stage("Resolving", "active"));
    recorder.send("evidence", { headline: "Reworking this video", items: [{ kind: "video", image: POST.items[0]!.image }] });
    recorder.send(...stage("Resolving", "done"));

    const [get] = recorder.steps();
    expect(get!.evidence?.source).toBeUndefined();
    expect(get!.evidence?.items).toEqual([{ kind: "video", image: POST.items[0]!.image }]);
    expect(stepsSummary(recorder.steps())).toBe("Got the video · 1 step");
  });

  it("a chat-dispatched remix (a later run, prefixed) is built on its own post", () => {
    const { recorder } = remixRun();
    // A chat turn's second dispatch is prefixed "2:"; the remix's get step is that run's.
    const chat = createRunRecorder({ skill: "chat", send: () => {} });
    chat.send("dispatch", { skill: "hooks" });
    chat.send("dispatch", { skill: "remix" });
    chat.send(...stage("Resolving", "active"));
    chat.send("evidence", POST);
    const get = chat.steps().find((s) => s.id === "2:get");
    expect(get?.evidence?.source?.handle).toBe("seattlehanddoc");
    expect(recorder.steps()).toEqual([]);
  });
});
