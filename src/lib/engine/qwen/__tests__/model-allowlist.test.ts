// src/lib/engine/qwen/__tests__/model-allowlist.test.ts
/**
 * The guard (engine program Part 1): a model id may be written in exactly two files, the registry
 * (roles.ts) and the price table (cost.ts, which also prices rows written by retired models). Anywhere
 * else in src/ a model id string is a call bypassing the registry. Comments are free: only string
 * literals count, found through the TypeScript AST so prose never trips it.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ALLOWED_MODELS, ROLES } from "../roles";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../../../../"); // src/
const ALLOWED_FILES = new Set(["lib/engine/qwen/roles.ts", "lib/engine/qwen/cost.ts"]);
/**
 * Temporary: removed by Task 9 (dead Gemini/DeepSeek cleanup); this set must be empty when Task 9 lands.
 * The intelligence service's dead labels and three dead files; nothing else may be added here.
 */
const TASK9_PENDING = new Set([
  "lib/ai/intelligence-service.ts",
  "lib/engine/corpus/embedder.ts",
  "lib/engine/retrieval/embedder.ts",
  "lib/engine/gemini/cost.ts",
]);
/** A string literal that IS a model id (labels like "gemini" or "deepseek_reasoning" are not). */
const MODEL_ID = /^(qwen\d[\w.-]*|qwen-[\w.-]+|qwq-[\w.-]+|gemini-\d[\w.-]*|gemini-embedding[\w.-]*|deepseek-[\w.-]+|text-embedding-[\w.-]+|gpt-[\w.-]+|claude-[\w.-]+)$/i;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      // src/test/ holds fixtures (they may name models); a production folder named `test` elsewhere
      // (e.g. app/api/tools/test/) is scanned like any other.
      if (e.name === "__tests__" || e.name === "node_modules" || relative(SRC, p) === "test") continue;
      out.push(...sourceFiles(p));
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

function modelIdsIn(file: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (n: ts.Node): void => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && MODEL_ID.test(n.text)) found.push(n.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

describe("model allowlist guard", () => {
  it("names models only in roles.ts and cost.ts", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const rel = relative(SRC, file);
      if (ALLOWED_FILES.has(rel) || TASK9_PENDING.has(rel)) continue;
      for (const id of modelIdsIn(file)) offenders.push(`${rel}: "${id}"`);
    }
    expect(offenders).toEqual([]);
  });

  it("skips a Task 9 file only while it still names a model (then the entry must go)", () => {
    for (const rel of TASK9_PENDING) {
      const file = join(SRC, rel);
      expect(existsSync(file) && modelIdsIn(file).length > 0, rel).toBe(true);
    }
  });

  it("registers only allowed models", () => {
    for (const spec of Object.values(ROLES)) expect(ALLOWED_MODELS.has(spec.model)).toBe(true);
  });
});
