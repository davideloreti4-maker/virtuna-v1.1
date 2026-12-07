// src/lib/run-steps/__tests__/routes-wired.test.ts
/**
 * A guard, not a proof: every route that runs a skill sends through a recorder named for its run, its
 * answer's row takes the steps, and it waits for the last progress write before it closes. Read from
 * the sources so a new route or a refactor that drops the wrapper fails here. What each family DOES is
 * proven by its route test: hooks (holds its question), chat (holds its question, behind Stop),
 * explore (finds the question the client stored), react (live only).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "../../../..");
type Persist = "holds" | "finds" | "none";
const ROUTES: Array<[file: string, recorder: string, persist: Persist]> = [
  ["src/app/api/tools/hooks/route.ts", 'createRunRecorder({ skill: "hooks", send: sendFrame', "holds"],
  ["src/app/api/tools/ideas/route.ts", 'createRunRecorder({ skill: "ideas", send: sendFrame', "holds"],
  ["src/app/api/tools/script/route.ts", 'createRunRecorder({ skill: "script", send: sendFrame', "holds"],
  ["src/app/api/tools/chat/route.ts", "createRunRecorder({", "holds"],
  ["src/app/api/tools/remix/run/route.ts", 'createRunRecorder({ skill: "remix", send: sendFrame', "finds"],
  ["src/app/api/tools/explore/route.ts", 'createRunRecorder({ skill: "explore", send: sendFrame', "finds"],
  ["src/app/api/tools/refine/route.ts", 'createRunRecorder({ skill: skill === "hooks" ? "refine:hooks" : "refine:ideas", send: sendFrame', "none"],
  ["src/app/api/account-read/route.ts", 'createRunRecorder({ skill: "account", send: sendFrame', "holds"],
];

describe.each(ROUTES)("%s", (file, recorder, persist) => {
  const source = readFileSync(join(ROOT, file), "utf8");

  it("sends through a recorder named for its run", () => {
    expect(source).toContain(recorder);
  });

  it("its answer takes the steps, and it waits for the last write before closing", () => {
    expect(source).toMatch(/recorder\.(forAnswer|close)\(\)/);
    expect(source).toMatch(/await recorder\.flush\(\);\s*try \{\s*controller\.close\(\);/);
  });

  it(`keeps its run: ${persist}`, () => {
    expect(source.includes("questionRunWriter(")).toBe(persist === "holds");
    expect(source.includes("recentQuestionRunWriter(")).toBe(persist === "finds");
  });
});
