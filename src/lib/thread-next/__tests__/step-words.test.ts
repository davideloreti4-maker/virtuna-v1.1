import { describe, expect, it } from "vitest";
import { stepWords } from "@/lib/thread-next/step-words";

describe("stepWords", () => {
  it("says the step alone before its words are known", () => {
    expect(stepWords({ kind: "library" })).toBe("Looking through proven videos");
    expect(stepWords({ kind: "web" })).toBe("Searching the web");
    expect(stepWords({ kind: "page" })).toBe("Reading a page");
    expect(stepWords({ kind: "card" })).toBe("Putting it in a card");
  });
  it("quotes the model's own words once known", () => {
    expect(stepWords({ kind: "library", detail: "gym transformation hooks" })).toBe("Looking through proven videos: gym transformation hooks");
    expect(stepWords({ kind: "web", detail: "TikTok Shop's seller fee" })).toBe("Searching the web for TikTok Shop's seller fee");
    expect(stepWords({ kind: "page", detail: "tiktok.com" })).toBe("Reading tiktok.com");
  });
  it("a card never takes words, and blank words are none", () => {
    expect(stepWords({ kind: "card", detail: "x" })).toBe("Putting it in a card");
    expect(stepWords({ kind: "web", detail: "  " })).toBe("Searching the web");
  });
});
