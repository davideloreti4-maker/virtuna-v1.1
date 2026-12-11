import { describe, expect, it } from "vitest";
import { MAX_STEP_DETAIL, createStepTracker, parseStepFrame, stepDetail, stepKindOf, type StepFrame } from "@/lib/tools/chat-steps";

describe("stepKindOf", () => {
  it("names the four tools that are steps", () => {
    expect(stepKindOf("search_corpus")).toBe("library");
    expect(stepKindOf("web_search")).toBe("web");
    expect(stepKindOf("read_page")).toBe("page");
    expect(stepKindOf("emit_card")).toBe("card");
  });
  it("names the three live tools (Part 2 §5)", () => {
    expect(stepKindOf("read_video")).toBe("video");
    expect(stepKindOf("find_videos")).toBe("find");
    expect(stepKindOf("read_creator")).toBe("creator");
  });
  it("is null for skills, the other free tools and inherited names", () => {
    for (const name of ["generate_hooks", "request_input", "revise_remix", "constructor", "toString", ""]) {
      expect(stepKindOf(name)).toBeNull();
    }
  });
});

describe("stepDetail", () => {
  it("is the library query, the web question, the page's host", () => {
    expect(stepDetail("library", { query: "  gym transformation\nhooks " })).toBe("gym transformation hooks");
    expect(stepDetail("web", { question: "What is TikTok's max upload length?" })).toBe("What is TikTok's max upload length?");
    expect(stepDetail("page", { url: "https://www.lidl.de/offers?x=1" })).toBe("lidl.de");
  });
  it("is undefined when there is nothing to say, and always for a card", () => {
    expect(stepDetail("library", {})).toBeUndefined();
    expect(stepDetail("web", { question: "   " })).toBeUndefined();
    expect(stepDetail("page", { url: "not a link" })).toBeUndefined();
    expect(stepDetail("card", { query: "x" })).toBeUndefined();
  });
  it("is the video link's host, the live search's words, the creator's @handle", () => {
    expect(stepDetail("video", { url: "https://www.tiktok.com/@example_creator/video/1" })).toBe("tiktok.com");
    expect(stepDetail("find", { query: "  air fryer\ndinners " })).toBe("air fryer dinners");
    expect(stepDetail("creator", { handle: "example_creator", platform: "tiktok" })).toBe("@example_creator");
    // The schema says "without @"; one the model adds anyway is not doubled.
    expect(stepDetail("creator", { handle: "@example_creator" })).toBe("@example_creator");
    expect(stepDetail("video", { url: "not a link" })).toBeUndefined();
    expect(stepDetail("find", {})).toBeUndefined();
    expect(stepDetail("creator", { handle: " @ " })).toBeUndefined();
  });
  it("is cut at MAX_STEP_DETAIL characters", () => {
    expect(stepDetail("web", { question: "a".repeat(300) })).toHaveLength(MAX_STEP_DETAIL);
  });
});

describe("parseStepFrame", () => {
  it("reads a well-formed frame", () => {
    expect(parseStepFrame({ id: "1:0", kind: "web", detail: "q", status: "active" })).toEqual({ id: "1:0", kind: "web", detail: "q", status: "active" });
    expect(parseStepFrame({ id: "1:0", kind: "card", status: "done" })).toEqual({ id: "1:0", kind: "card", status: "done" });
  });
  it("reads the live tools' kinds", () => {
    for (const kind of ["video", "find", "creator"]) {
      expect(parseStepFrame({ id: "1:0", kind, detail: "d", status: "active" })).toEqual({ id: "1:0", kind, detail: "d", status: "active" });
    }
    expect(parseStepFrame({ id: "1:0", kind: "find", status: "done", failed: true })).toEqual({ id: "1:0", kind: "find", status: "done", failed: true });
  });
  it("is null for anything malformed", () => {
    expect(parseStepFrame(null)).toBeNull();
    expect(parseStepFrame({ id: "", kind: "web", status: "active" })).toBeNull();
    expect(parseStepFrame({ id: "1:0", kind: "skill", status: "active" })).toBeNull();
    expect(parseStepFrame({ id: "1:0", kind: "web", status: "running" })).toBeNull();
  });
});

describe("createStepTracker", () => {
  const run = () => {
    const frames: StepFrame[] = [];
    return { frames, t: createStepTracker((f) => frames.push(f)) };
  };

  it("start → detail → done, once each", () => {
    const { frames, t } = run();
    t.start("1:0", "web");
    t.start("1:0", "web");
    t.detail("1:0", "q");
    t.done("1:0");
    t.done("1:0");
    expect(frames).toEqual([
      { id: "1:0", kind: "web", status: "active" },
      { id: "1:0", kind: "web", detail: "q", status: "active" },
      { id: "1:0", kind: "web", status: "done" },
    ]);
  });

  it("says nothing for a detail of a step not open, or with no words", () => {
    const { frames, t } = run();
    t.detail("9:9", "q");
    t.start("1:0", "library");
    t.detail("1:0", undefined);
    expect(frames).toEqual([{ id: "1:0", kind: "library", status: "active" }]);
  });

  it("closeAll ends every step still open, and only those", () => {
    const { frames, t } = run();
    t.start("1:0", "web");
    t.start("1:1", "page");
    t.done("1:0");
    t.closeAll();
    t.closeAll();
    expect(frames.filter((f) => f.status === "done").map((f) => f.id)).toEqual(["1:0", "1:1"]);
  });

  it("never restarts a step that ended", () => {
    const { frames, t } = run();
    t.start("1:0", "card");
    t.done("1:0");
    t.start("1:0", "card");
    expect(frames).toHaveLength(2);
  });
});
