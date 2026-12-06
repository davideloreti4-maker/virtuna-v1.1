import { describe, it, expect } from "vitest";
import { spokenLine } from "../spoken-line";
import { cardLine } from "@/lib/discover-next/card";
import { MEASURED_NOTES, REAL_LINES } from "./measured-notes";

describe("spokenLine — a line somebody said, or null", () => {
  it.each(MEASURED_NOTES)("a note measured in the live library (%j) is no line", (note) => {
    expect(spokenLine(note)).toBeNull();
  });

  it.each(REAL_LINES)("a real line (%j) is kept as written", (line) => {
    expect(spokenLine(line)).toBe(line);
  });

  it("collapses whitespace and trims", () => {
    expect(spokenLine("  Stop   scrolling,\n read this. ")).toBe("Stop scrolling, read this.");
  });

  it.each([null, undefined, 42, {}, ["a line"], "", "   ", "🔥🔥", "none", "N/A", "null"])(
    "%j is no line",
    (value) => {
      expect(spokenLine(value)).toBeNull();
    },
  );

  it("is the rule the Discover card uses, so a card and a prompt never disagree", () => {
    for (const value of [...MEASURED_NOTES, ...REAL_LINES]) {
      expect(cardLine(value)).toBe(spokenLine(value));
    }
  });
});
