/**
 * `<!-- … -->` notes in `.planning/corpus/*.md` are for the people who edit the corpus; the compiler
 * (`scripts/regen-kc.ts`) strips them so they never reach a prompt. A lazy regex alone fails quietly
 * both ways: an unclosed `<!--` leaked the note into every prompt, and a nested one ended the strip at
 * the inner `-->`, so the rest of the outer note leaked too. The compiler now refuses to write.
 */
import { describe, expect, it } from "vitest";

import { stripAuthoringNotes } from "../../../../scripts/regen-kc";

describe("stripAuthoringNotes", () => {
  it("strips a balanced note and collapses the gap it leaves", () => {
    const md = "# Slice\n\n<!-- curated 2026-06-17, D-10 -->\n\n\nThe rule.\n<!-- a second\n   note -->\nThe end.\n";
    expect(stripAuthoringNotes(md)).toBe("# Slice\n\nThe rule.\n\nThe end.\n");
  });

  it("throws on an unclosed note instead of leaking it into the prompt", () => {
    expect(() => stripAuthoringNotes("The rule.\n<!-- deferred to P5\nThe end.\n")).toThrow(/unclosed/i);
  });

  it("throws on a nested note instead of leaking the outer note's tail", () => {
    expect(() => stripAuthoringNotes("<!-- outer <!-- inner --> outer tail -->\nThe rule.\n")).toThrow(/nested/i);
  });

  it("throws on a close with no open", () => {
    expect(() => stripAuthoringNotes("The rule. -->\n")).toThrow(/no "<!--"/);
  });
});
