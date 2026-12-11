import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// ─────────────────────────────────────────────────────────────────────────────
// The remix page is the result page's sibling and keeps its rules (result-guard.test.ts, CLAUDE.md "New look"):
//   1. Tokens only: no colour literal (a hex or rgb() would not follow the theme).
//   2. No glass of its own: the one glass on the page is the result's play mark (player.tsx).
//   3. No type size outside the role scale, and no `font-[500]` (the named weights re-value in dark).
//   4. Copy: no em dash, no arrow in a button.
//   5. Shadows through the scoped variable (`shadow-[var(--shadow-float)]`), never the `shadow-float` utility.
// The page's own files only (the folder's top level): the design variants beside them are local history.
// PURE FS test (default `node` env).
// ─────────────────────────────────────────────────────────────────────────────

const DIR = join(__dirname, "..");

const FILES = readdirSync(DIR, { withFileTypes: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
  .map((e) => e.name);

/** Source with comments removed, so prose in a comment cannot trip it. */
function code(file: string): string {
  return readFileSync(join(DIR, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("remix page: the result page's rules", () => {
  it("finds the page's parts (guards against a walker that matches nothing)", () => {
    expect(FILES).toEqual(expect.arrayContaining(["remix-page.tsx", "beat-row.tsx", "remix-video.tsx", "pinned-player.tsx", "verdict-card.tsx", "version-switch.tsx"]));
  });

  it.each(FILES)("%s carries no colour literal", (file) => {
    const src = code(file);
    expect(src.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    expect(src.match(/\b(rgba?|hsla?|oklch)\(/g) ?? []).toEqual([]);
  });

  it.each(FILES)("%s uses no glass", (file) => {
    expect(/backdropFilter|backdrop-blur/i.test(code(file))).toBe(false);
  });

  it.each(FILES)("%s sets no type size outside the role scale, and no font-[500]", (file) => {
    const src = code(file);
    expect(src.match(/\btext-\[\d+(\.\d+)?(px|rem|em)\]/g) ?? []).toEqual([]);
    expect(src.match(/font-\[500\]/g) ?? []).toEqual([]);
  });

  it.each(FILES)("%s writes no em dash and no arrow", (file) => {
    expect(code(file).match(/[—→←]/g) ?? []).toEqual([]);
  });

  it.each(FILES)("%s writes shadows through the scoped variable", (file) => {
    expect(code(file).match(/\bshadow-float\b/g) ?? []).toEqual([]);
  });

  // Polish round 1, item 1 (owner 2026-12-11): the page already is the script, so it offers no "Script it" and takes
  // no handoff for one; the chat's card keeps its own.
  it.each([...FILES, "../../app/(app)/dev/remix/dev-remix.tsx"])("%s has no Script it", (file) => {
    expect(code(file).match(/Script it|onScript/g) ?? []).toEqual([]);
  });
});
