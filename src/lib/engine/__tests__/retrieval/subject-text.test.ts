/**
 * buildSubjectText (D-06): the subject formula must be byte-identical across the backfill and
 * predict-time paths. Moved from the deleted retrieval/embedder.test.ts on 2026-12-10.
 */
import { describe, expect, it } from "vitest";
import { buildSubjectText } from "@/lib/engine/retrieval/subject-text";

describe("buildSubjectText (D-06)", () => {
  it("produces byte-identical output for identical inputs", () => {
    const a = buildSubjectText({
      primary_slug: "beauty",
      creator_handle: "Charli",
      caption: "GRWM!",
      hashtags: ["fyp", "makeup"],
    });
    const b = buildSubjectText({
      primary_slug: "beauty",
      creator_handle: "Charli",
      caption: "GRWM!",
      hashtags: ["fyp", "makeup"],
    });
    expect(a).toBe(b);
    expect(a).toBe("[niche:beauty] @charli: GRWM!\n#fyp #makeup");
  });

  it("treats null fields as empty strings", () => {
    expect(
      buildSubjectText({
        primary_slug: "tech-gadgets",
        creator_handle: null,
        caption: null,
        hashtags: null,
      }),
    ).toBe("[niche:tech-gadgets] @: \n");
  });

  it("truncates caption to 500 chars", () => {
    const long = "x".repeat(600);
    const out = buildSubjectText({
      primary_slug: "comedy",
      creator_handle: "user",
      caption: long,
      hashtags: [],
    });
    expect(out).toContain("x".repeat(500));
    expect(out).not.toContain("x".repeat(501));
  });

  it("lowercases the handle", () => {
    const out = buildSubjectText({
      primary_slug: "fitness",
      creator_handle: "Charli_DAMELIO",
      caption: "hi",
      hashtags: [],
    });
    expect(out).toContain("@charli_damelio:");
  });

  it("treats null primary_slug as empty string", () => {
    const out = buildSubjectText({
      primary_slug: null,
      creator_handle: "abc",
      caption: "hello",
      hashtags: ["tag1"],
    });
    expect(out).toBe("[niche:] @abc: hello\n#tag1");
  });

  it("space-joins hashtags with # prefix", () => {
    const out = buildSubjectText({
      primary_slug: "beauty",
      creator_handle: "user",
      caption: "",
      hashtags: ["a", "b", "c"],
    });
    expect(out).toContain("#a #b #c");
  });
});
