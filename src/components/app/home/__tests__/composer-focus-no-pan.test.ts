import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner 2026-12-11 ("the composer or the page bugs out / moves around" in Safari): a focus on the docked field
// that lets the browser scroll makes iOS Safari pan the page for the keyboard while the keyboard hook raises the
// field too (`use-keyboard-viewport`): two movements at once. The docked field is always focused in place.
const FILES = ["src/components/app/home/composer.tsx", "src/components/thread-next/ask-panel.tsx"];

describe("the docked field is focused without scrolling the page", () => {
  it.each(FILES)("%s has no bare focus() on a text field", (file) => {
    const source = readFileSync(file, "utf8");
    const bare = source.split("\n").filter((line) => /(textarea|field)\??\.focus\(\)/.test(line));
    expect(bare).toEqual([]);
  });
});
