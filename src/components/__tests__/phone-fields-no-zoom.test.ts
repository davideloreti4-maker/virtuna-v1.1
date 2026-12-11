import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner 2026-12-11 ("the composer or the page bugs out" in Safari): iOS Safari zooms the page in on a field whose
// text is under 16px, and a zoomed page also turns the keyboard hook off (`vv.scale >= 1.01`), so the docked field
// stopped riding the keyboard. On a phone these fields take the phone's reading size, 17 (`text-lead`, iOS's body),
// as the composer does; `!` because the new look's `next:` sizes outrank a plain media variant.
const FIELDS: Array<[file: string, marker: string]> = [
  ["src/components/thread/input-request-block.tsx", "const INPUT_CLASS ="],
  ["src/components/primitives/CommandPalette.tsx", "placeholder={placeholder}"],
  ["src/components/editor/editor-field.tsx", "resize-none bg-transparent"],
];

describe("text fields a phone reaches are 16px or more (no zoom on focus)", () => {
  it.each(FIELDS)("%s", (file, marker) => {
    const source = readFileSync(file, "utf8");
    const at = source.indexOf(marker);
    expect(at).toBeGreaterThan(-1);
    expect(source.slice(at, at + 700)).toContain("max-md:text-lead!");
  });
});
