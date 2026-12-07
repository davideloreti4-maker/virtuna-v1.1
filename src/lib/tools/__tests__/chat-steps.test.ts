import { describe, expect, it } from "vitest";
import { MAX_STEP_DETAIL, createStepTracker, parseStepFrame, stepDetail, stepKindOf, type StepFrame } from "@/lib/tools/chat-steps";

describe("stepKindOf", () => {
  it("names the four tools that are steps", () => {
    expect(stepKindOf("search_corpus")).toBe("library");
    expect(stepKindOf("web_search")).toBe("web");
    expect(stepKindOf("read_page")).toBe("page");
    expect(stepKindOf("emit_card")).toBe("card");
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
  it("is cut at MAX_STEP_DETAIL characters", () => {
    expect(stepDetail("web", { question: "a".repeat(300) })).toHaveLength(MAX_STEP_DETAIL);
  });
});

describe("parseStepFrame", () => {
  it("reads a well-formed frame", () => {
    expect(parseStepFrame({ id: "1:0", kind: "web", detail: "q", status: "active" })).toEqual({ id: "1:0", kind: "web", detail: "q", status: "active" });
    expect(parseStepFrame({ id: "1:0", kind: "card", status: "done" })).toEqual({ id: "1:0", kind: "card", status: "done" });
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
