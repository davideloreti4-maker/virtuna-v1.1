import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// ─────────────────────────────────────────────────────────────────────────────
// Buttons are not pills in the new look (DESIGN-SYSTEM.md, "Next look: type, radius, parts": a button is
// `rounded-xl`, 10; `rounded-full` is for avatars, dots, the sheet handle and a few round controls).
// Twenty-one buttons had been overridden back to pills with `next:rounded-full` after that rule was written
// (Earn, Settings, Discover's sheets, the editor, the guide card); the owner ruled them all back to the
// Button's own radius on 2026-12-04. This keeps the override from coming back.
//
// The one allowed use is a round icon-only control (a 36 × 36 circle with no label), listed by file.
// PURE FS test (default `node` env).
// ─────────────────────────────────────────────────────────────────────────────

const ROOT = join(__dirname, "..", "..");

/** Round icon-only controls, which the rule keeps round. */
const ROUND_CONTROLS = new Set(["editor/editor-field.tsx"]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("no pill buttons in the new look", () => {
  it("no component overrides a button to `next:rounded-full`, but the round icon controls", () => {
    const offenders = sources(ROOT)
      .map((path) => relative(ROOT, path))
      .filter((file) => !ROUND_CONTROLS.has(file))
      .filter((file) => readFileSync(join(ROOT, file), "utf8").includes("next:rounded-full"));
    expect(offenders).toEqual([]);
  });

  it("the allowed round control still exists (a stale allowlist entry would hide nothing)", () => {
    for (const file of ROUND_CONTROLS) {
      expect(readFileSync(join(ROOT, file), "utf8")).toContain("next:rounded-full");
    }
  });
});
