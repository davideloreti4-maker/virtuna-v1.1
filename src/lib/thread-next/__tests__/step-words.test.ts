import { describe, expect, it } from "vitest";
import { stepWords } from "@/lib/thread-next/step-words";

describe("stepWords", () => {
  it("says the step alone before its words are known", () => {
    expect(stepWords({ kind: "library" })).toBe("Looking through proven videos");
    expect(stepWords({ kind: "web" })).toBe("Searching the web");
    expect(stepWords({ kind: "page" })).toBe("Reading a page");
    expect(stepWords({ kind: "card" })).toBe("Putting it in a card");
    expect(stepWords({ kind: "video" })).toBe("Reading the video");
    expect(stepWords({ kind: "find" })).toBe("Searching live for proven videos");
    expect(stepWords({ kind: "creator" })).toBe("Reading their recent posts");
  });
  it("quotes the model's own words once known", () => {
    expect(stepWords({ kind: "library", detail: "gym transformation hooks" })).toBe("Looking through proven videos: gym transformation hooks");
    expect(stepWords({ kind: "web", detail: "TikTok Shop's seller fee" })).toBe("Searching the web: TikTok Shop's seller fee");
    expect(stepWords({ kind: "page", detail: "tiktok.com" })).toBe("Reading tiktok.com");
    expect(stepWords({ kind: "video", detail: "tiktok.com" })).toBe("Reading the video on tiktok.com");
    expect(stepWords({ kind: "find", detail: "air fryer dinners" })).toBe("Searching live for proven videos: air fryer dinners");
    expect(stepWords({ kind: "creator", detail: "@example_creator" })).toBe("Reading @example_creator's recent posts");
  });
  it("a card never takes words, and blank words are none", () => {
    expect(stepWords({ kind: "card", detail: "x" })).toBe("Putting it in a card");
    expect(stepWords({ kind: "web", detail: "  " })).toBe("Searching the web");
  });
});
