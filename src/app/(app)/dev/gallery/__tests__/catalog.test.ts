/**
 * The gallery's drift guard: it reads the per-screen dev pages' own sources, so a state added to one of
 * them, or to /dev/answers, fails here until the gallery shows it. (The old look's gallery drifted from the
 * thread for want of exactly this.)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PAGES, TABS, answerStatesShown, pageHref } from "../catalog";

const DEV = join(__dirname, "..", "..");
const source = (file: string) => readFileSync(join(DEV, file), "utf8");

/** The strings of `const NAME… = [ … ];` in a source. */
function arrayOf(text: string, name: string): string[] {
  const match = new RegExp(`const ${name}\\b[^=]*=\\s*\\[([\\s\\S]*?)\\];`).exec(text);
  if (!match) throw new Error(`no array ${name}`);
  return [...match[1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
}

/** The keys of `const NAME = { … } as const;` in a source. */
function keysOf(text: string, name: string): string[] {
  const match = new RegExp(`const ${name}\\s*=\\s*\\{([\\s\\S]*?)\\}\\s*as const;`).exec(text);
  if (!match) throw new Error(`no object ${name}`);
  return [...match[1]!.matchAll(/^\s*"?([\w-]+)"?\s*:/gm)].map((m) => m[1]!);
}

/** States /dev/answers has that the gallery leaves out on purpose, and why. */
const NOT_SHOWN: Record<string, string> = {
  d3: "p9 at 1440 wide: the same parts, laid out by the window's width, which a column cannot reproduce",
};

describe("/dev/gallery's catalog", () => {
  it("shows every /dev/answers state but the ones it names", () => {
    const states = arrayOf(source("answers/page.tsx"), "STATES");
    expect(states.length).toBeGreaterThan(30);
    const shown = answerStatesShown();
    const missing = states.filter((s) => !shown.has(s as never) && !(s in NOT_SHOWN));
    expect(missing).toEqual([]);
  });

  it.each(PAGES.map((g) => [g.label, g] as const))("Pages lists every state of %s, and no other", (_label, group) => {
    const text = source(group.source.file);
    const states = group.source.arrays.flatMap((name) => (name === "FIXTURES" ? keysOf(text, name) : arrayOf(text, name)));
    expect(states.length).toBeGreaterThan(0);
    expect([...group.states].sort()).toEqual([...states].sort());
  });

  it("names each exhibit once within its tab, so a jump lands on one", () => {
    for (const tab of TABS) {
      const ids = tab.sections.flatMap((s) => s.exhibits.map((e) => e.id));
      expect(new Set(ids).size, tab.id).toBe(ids.length);
    }
  });

  it("opens a screen's state at its own address", () => {
    const result = PAGES.find((g) => g.id === "result")!;
    expect(pageHref(result, "plays-split")).toBe("/dev/result?fixture=plays-split");
    const discover = PAGES.find((g) => g.id === "discover")!;
    expect(pageHref(discover, "creator-loading")).toBe("/dev/discover?state=creator-loading");
  });
});
