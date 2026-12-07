import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { LOGOS } from "../logos";
import { MARKS } from "../trust-marks";
import { WORDS } from "../words";

const SRC = join(process.cwd(), "src");

/** Every source file the app runs: not tests, not the dev gallery, not the landing itself (its own words prove nothing). */
function appSources(dir: string = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "__tests__" || entry === "node_modules" || entry === "dev" || entry === "marketing") continue;
      out.push(...appSources(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const FILES = appSources();
const calledIn = (evidence: RegExp) => FILES.filter((f) => evidence.test(readFileSync(f, "utf8")));

describe("the logo wall", () => {
  it("shows a model's logo only while the app's code calls that model", () => {
    const models = LOGOS.filter((c) => c.kind === "model");
    expect(models.length).toBeGreaterThan(0);
    for (const model of models) {
      expect(model.evidence, `${model.name} needs a pattern that only a call to it matches`).toBeInstanceOf(RegExp);
      const calls = calledIn(model.evidence!);
      if (model.live) expect(calls.length, `${model.name} is live on the landing but no source file calls it`).toBeGreaterThan(0);
    }
  });

  it("announces nothing as coming: no Claude, ChatGPT or App Store cell while the source does not call or ship them", () => {
    // Owner 2026-12-07: the "Coming soon" cells are gone. A model joins as kind "model" in the pull request that makes
    // the code call it (the test above then needs a call in src/ to pass).
    for (const name of ["Claude", "ChatGPT", "the App Store"]) expect(LOGOS.find((c) => c.name === name), name).toBeUndefined();
    expect(Object.values(WORDS.wall).join(" ")).not.toMatch(/Coming soon/);
    expect(WORDS.wall.model).toBe("Built on");
  });

  it("names the platforms, the models in use and the company, each live cell with its mark where one is drawn", () => {
    const live = LOGOS.filter((c) => c.live).map((c) => c.name);
    expect(live).toEqual(["TikTok", "Instagram", "YouTube", "Qwen", "Gemini", "Attila Labs"]);
    // only the models the code calls are "Built on"
    expect(LOGOS.filter((c) => c.kind === "model").map((c) => c.name)).toEqual(["Qwen", "Gemini"]);
    // the company is the one the footer's © line names
    expect(WORDS.footer.copyright).toContain("Attila Labs");
    for (const name of ["TikTok", "Instagram", "YouTube", "Qwen", "Gemini"]) expect(MARKS[name], name).toBeDefined();
  });
});
